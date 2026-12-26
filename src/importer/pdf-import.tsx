import { Asset } from 'expo-asset';
import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { z } from 'zod';

// The legacy pdf.js build is used for older Android WebViews. Metro is
// configured to treat .mjs as an asset extension, so these imports
// resolve to bundled asset modules (numbers), not JavaScript to execute in
// React Native. At import time they are copied next to the user's PDF in a
// private cache directory and loaded only by the hidden local WebView.
import pdfJsAsset from 'pdfjs-dist/legacy/build/pdf.min.mjs';
import pdfWorkerAsset from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs';

import { currentAppDefaults } from '@/store/defaults-store';

import { pdfItemsToPendingImport } from './pdf-grid.ts';
import type { PendingImport } from './types.ts';

/** Timetables are small; anything bigger is almost certainly the wrong file. */
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_PAGES = 20;
const MAX_TEXT_ITEMS = 20_000;
const EXTRACTION_TIMEOUT_MS = 45_000;

export interface PdfImportJob {
  id: string;
  fileName: string;
  /** file:// URI of the private cache directory holding the staged files. */
  directoryUri: string;
  /** file:// URI of the local extractor page inside that directory. */
  htmlUri: string;
}

const pdfTextItemSchema = z.object({
  text: z.string().min(1).max(500),
  x: z.number().finite(),
  y: z.number().finite(),
  page: z.number().int().min(1).max(MAX_PAGES),
});

const pdfMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('success'),
    items: z.array(pdfTextItemSchema).max(MAX_TEXT_ITEMS),
    pageCount: z.number().int().min(1),
    processedPages: z.number().int().min(1).max(MAX_PAGES),
    truncatedPages: z.boolean(),
    truncatedItems: z.boolean(),
  }),
  z.object({
    type: z.literal('error'),
    code: z.enum(['password', 'scanned', 'parse', 'too-large']),
    message: z.string().max(500).optional(),
  }),
]);

function extractorHtml(): string {
  // Everything referenced here is a sibling file in the staged cache
  // directory: pdf.min.mjs, pdf.worker.min.mjs and input.pdf. There is no
  // CDN, no remote font/CMap URL and no network request in this page.
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>MarkMe PDF extractor</title>
  </head>
  <body>
    <script>
      window.__markmePost = function (payload) {
        if (window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage(JSON.stringify(payload));
        }
      };
      window.addEventListener('error', function (event) {
        window.__markmePost({
          type: 'error',
          code: 'parse',
          message: String(event.message || 'PDF extractor failed to load'),
        });
      });
    </script>
    <script type="module">
      const MAX_PAGES = ${MAX_PAGES};
      const MAX_TEXT_ITEMS = ${MAX_TEXT_ITEMS};
      const post = window.__markmePost;

      function cleanText(value) {
        return String(value || '').replace(/\\s+/g, ' ').trim().slice(0, 500);
      }

      async function extract() {
        let loadingTask = null;
        let pdf = null;
        try {
          const pdfjsLib = await import('./pdf.min.mjs');
          pdfjsLib.GlobalWorkerOptions.workerSrc = './pdf.worker.min.mjs';

          const response = await fetch('./input.pdf');
          if (!response.ok) throw new Error('Staged PDF could not be read');
          const data = new Uint8Array(await response.arrayBuffer());

          loadingTask = pdfjsLib.getDocument({
            data,
            disableFontFace: true,
            useSystemFonts: false,
            verbosity: 0,
          });
          loadingTask.onPassword = function () {
            post({ type: 'error', code: 'password' });
            if (loadingTask) loadingTask.destroy().catch(function () {});
          };

          pdf = await loadingTask.promise;
          const pageCount = pdf.numPages;
          const processedPages = Math.min(pageCount, MAX_PAGES);
          const items = [];
          let truncatedItems = false;

          for (let pageNumber = 1; pageNumber <= processedPages; pageNumber += 1) {
            const page = await pdf.getPage(pageNumber);
            try {
              const content = await page.getTextContent();
              for (const item of content.items) {
                if (!item || typeof item.str !== 'string') continue;
                const text = cleanText(item.str);
                if (!text || !Array.isArray(item.transform)) continue;
                const x = Number(item.transform[4]);
                const y = Number(item.transform[5]);
                if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
                if (items.length >= MAX_TEXT_ITEMS) {
                  truncatedItems = true;
                  break;
                }
                items.push({ text, x, y, page: pageNumber });
              }
            } finally {
              page.cleanup();
            }
            if (truncatedItems) break;
          }

          if (!items.length) {
            post({ type: 'error', code: 'scanned' });
            return;
          }

          post({
            type: 'success',
            items,
            pageCount,
            processedPages,
            truncatedPages: pageCount > processedPages,
            truncatedItems,
          });
        } catch (error) {
          const name = error && error.name ? String(error.name) : '';
          const message = error && error.message ? String(error.message) : String(error);
          if (name === 'PasswordException' || /password/i.test(message)) {
            post({ type: 'error', code: 'password', message });
          } else {
            post({ type: 'error', code: 'parse', message });
          }
        } finally {
          if (pdf) {
            try { await pdf.cleanup(); } catch (e) {}
          }
          if (loadingTask) await loadingTask.destroy().catch(function () {});
        }
      }

      extract();
    </script>
  </body>
</html>`;
}

function deleteQuietly(target: Directory | File): void {
  try {
    if (target.exists) target.delete();
  } catch {
    // Cache cleanup is best-effort; the OS can also purge the cache.
  }
}

async function copyAssetTo(assetModule: number, destination: File): Promise<void> {
  const [asset] = await Asset.loadAsync(assetModule);
  if (!asset?.localUri) {
    throw new Error('PDF reader asset could not be prepared on this device.');
  }
  await new File(asset.localUri).copy(destination);
}

/**
 * Opens the system picker for one PDF and stages it, together with the two
 * local pdf.js files and the extractor page, in a private cache directory.
 * Returns null when the user cancels. The staged directory is deleted by
 * PdfImportWebView when extraction finishes, fails, or times out.
 */
export async function pickAndStagePdfTimetable(): Promise<PdfImportJob | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: 'application/pdf',
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (result.canceled || !result.assets?.length) return null;

  const picked = result.assets[0];
  const pickedFile = new File(picked.uri);
  let directory: Directory | null = null;

  try {
    if (!picked.name.toLowerCase().endsWith('.pdf')) {
      throw new Error(
        `"${picked.name}" PDF nahi hai. Please timetable ki .pdf file choose karo.`,
      );
    }
    if (
      (picked.size !== undefined && picked.size > MAX_FILE_BYTES) ||
      pickedFile.size > MAX_FILE_BYTES
    ) {
      throw new Error('Ye PDF 10 MB se badi hai. Please sirf timetable PDF choose karo.');
    }

    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    directory = new Directory(Paths.cache, `markme-pdf-import-${id}`);
    directory.create({ intermediates: true, idempotent: true });

    const inputPdf = new File(directory, 'input.pdf');
    await pickedFile.copy(inputPdf);
    await copyAssetTo(pdfJsAsset, new File(directory, 'pdf.min.mjs'));
    await copyAssetTo(pdfWorkerAsset, new File(directory, 'pdf.worker.min.mjs'));

    const htmlFile = new File(directory, 'extract.html');
    await htmlFile.write(extractorHtml());

    return {
      id,
      fileName: picked.name,
      directoryUri: directory.uri,
      htmlUri: htmlFile.uri,
    };
  } catch (error) {
    if (directory) deleteQuietly(directory);
    throw error;
  } finally {
    // copyToCacheDirectory gave us a cache copy; the staged input.pdf is the
    // only copy extraction needs, so remove the picker copy immediately.
    deleteQuietly(pickedFile);
  }
}

interface PdfImportWebViewProps {
  job: PdfImportJob;
  onSuccess: (pending: PendingImport) => void;
  onError: (error: Error) => void;
}

/**
 * Hidden, local-only WebView that runs pdf.js against the staged PDF.
 * Navigation is locked to the staged directory; the page itself only loads
 * sibling files. The staged directory (including input.pdf) is deleted on
 * unmount, which the parent triggers on success, error, and timeout.
 */
export function PdfImportWebView({ job, onSuccess, onError }: PdfImportWebViewProps) {
  const settledRef = useRef(false);
  const callbacksRef = useRef({ onSuccess, onError });

  // Keep the latest callbacks available to the timeout/message handlers
  // without assigning to a ref during render (React lint rule).
  useEffect(() => {
    callbacksRef.current = { onSuccess, onError };
  });

  useEffect(() => {
    const timeout = setTimeout(() => {
      if (settledRef.current) return;
      settledRef.current = true;
      callbacksRef.current.onError(
        new Error(
          'PDF read karne me bahut time lag gaya. Chhoti text-based PDF try karo, ya Excel/manual import use karo.',
        ),
      );
    }, EXTRACTION_TIMEOUT_MS);

    return () => {
      clearTimeout(timeout);
      deleteQuietly(new Directory(job.directoryUri));
    };
  }, [job.directoryUri]);

  function fail(error: Error) {
    if (settledRef.current) return;
    settledRef.current = true;
    callbacksRef.current.onError(error);
  }

  function handleMessage(event: WebViewMessageEvent) {
    if (settledRef.current) return;

    let parsed: z.infer<typeof pdfMessageSchema>;
    try {
      parsed = pdfMessageSchema.parse(JSON.parse(event.nativeEvent.data));
    } catch {
      fail(new Error('PDF reader se invalid response aaya. Dobara try karo.'));
      return;
    }

    if (parsed.type === 'error') {
      if (parsed.code === 'password') {
        fail(
          new Error(
            'Ye PDF password-protected hai. Password hata kar dobara try karo, ya Excel/manual import use karo.',
          ),
        );
      } else if (parsed.code === 'scanned') {
        fail(
          new Error(
            'Ye scanned/photo PDF lagti hai, isme selectable text nahi mila. OCR abhi baad me aayega — abhi text-based PDF, Excel/CSV ya manual builder use karo.',
          ),
        );
      } else if (parsed.code === 'too-large') {
        fail(new Error('Ye PDF bahut badi hai. Please sirf timetable PDF choose karo.'));
      } else {
        fail(
          new Error(
            'PDF read nahi ho payi. File corrupt ho sakti hai — text-based PDF dobara export karke try karo, ya Excel/manual import use karo.',
          ),
        );
      }
      return;
    }

    if (!parsed.items.length) {
      fail(
        new Error(
          'Ye scanned/photo PDF lagti hai, isme selectable text nahi mila. OCR abhi baad me aayega — abhi text-based PDF, Excel/CSV ya manual builder use karo.',
        ),
      );
      return;
    }

    try {
      const pending = pdfItemsToPendingImport(
        parsed.items,
        job.fileName,
        {
          pageCount: parsed.pageCount,
          processedPages: parsed.processedPages,
          truncatedPages: parsed.truncatedPages,
          truncatedItems: parsed.truncatedItems,
        },
        currentAppDefaults(),
      );
      settledRef.current = true;
      callbacksRef.current.onSuccess(pending);
    } catch {
      fail(new Error('PDF timetable format me convert nahi ho payi. Excel/manual import try karo.'));
    }
  }

  return (
    <View pointerEvents="none" style={styles.hidden} collapsable={false}>
      <WebView
        source={{ uri: job.htmlUri }}
        allowingReadAccessToURL={job.directoryUri}
        originWhitelist={['file://*', 'about:blank']}
        onShouldStartLoadWithRequest={(request) =>
          request.url === 'about:blank' || request.url.startsWith(job.directoryUri)
        }
        onMessage={handleMessage}
        onError={() =>
          fail(new Error('PDF reader load nahi hua. App restart karke dobara try karo.'))
        }
        onHttpError={() =>
          fail(new Error('PDF reader load nahi hua. App restart karke dobara try karo.'))
        }
        javaScriptEnabled
        domStorageEnabled={false}
        cacheEnabled={false}
        incognito
        allowFileAccess
        allowFileAccessFromFileURLs
        allowUniversalAccessFromFileURLs
        mixedContentMode="never"
        setSupportMultipleWindows={false}
        javaScriptCanOpenWindowsAutomatically={false}
        style={styles.webView}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  hidden: {
    position: 'absolute',
    width: 1,
    height: 1,
    opacity: 0,
    overflow: 'hidden',
  },
  webView: {
    width: 1,
    height: 1,
    backgroundColor: 'transparent',
  },
});
