import type { CanonicalTimetable, TimetableSlot } from './timetable';

function slot(
  id: string,
  subjectId: string,
  day: number,
  startMinute: number,
  endMinute: number,
  room: string,
): TimetableSlot {
  return {
    id,
    subjectId,
    day,
    startMinute,
    endMinute,
    room,
    group: 'All',
    slotCode: null,
    weekPattern: 'every',
    confidence: 1,
    warnings: [],
  };
}

export const demoTimetable: CanonicalTimetable = {
  version: 1,
  warnings: [],
  subjects: [
    {
      id: 'dsa',
      code: 'CSE201',
      name: 'Data Structures',
      kind: 'theory',
      faculty: '',
      color: '#4F46E5',
      targetPercent: 75,
    },
    {
      id: 'dbms',
      code: 'CSE202',
      name: 'Database Management',
      kind: 'theory',
      faculty: '',
      color: '#0369A1',
      targetPercent: 75,
    },
    {
      id: 'os',
      code: 'CSE203',
      name: 'Operating Systems',
      kind: 'theory',
      faculty: '',
      color: '#7C3AED',
      targetPercent: 75,
    },
    {
      id: 'maths',
      code: 'MAT201',
      name: 'Probability and Statistics',
      kind: 'theory',
      faculty: '',
      color: '#A14002',
      targetPercent: 75,
    },
    {
      id: 'ai-lab',
      code: 'CSE204L',
      name: 'AI Lab',
      kind: 'lab',
      faculty: '',
      color: '#00696E',
      targetPercent: 75,
    },
  ],
  slots: [
    slot('mon-dsa', 'dsa', 1, 540, 600, 'AB1-204'),
    slot('mon-dbms', 'dbms', 1, 600, 660, 'AB1-204'),
    slot('mon-maths', 'maths', 1, 680, 740, 'AB2-101'),

    slot('tue-os', 'os', 2, 540, 600, 'AB1-305'),
    slot('tue-dsa', 'dsa', 2, 600, 660, 'AB1-305'),
    slot('tue-ai-lab', 'ai-lab', 2, 680, 780, 'Lab-3'),

    slot('wed-dbms', 'dbms', 3, 540, 600, 'AB1-204'),
    slot('wed-maths', 'maths', 3, 600, 660, 'AB2-101'),
    slot('wed-os', 'os', 3, 680, 740, 'AB1-305'),

    slot('thu-dsa', 'dsa', 4, 540, 600, 'AB1-204'),
    slot('thu-os', 'os', 4, 600, 660, 'AB1-305'),
    slot('thu-dbms', 'dbms', 4, 680, 740, 'AB1-204'),

    slot('fri-maths', 'maths', 5, 540, 600, 'AB2-101'),
    slot('fri-ai-lab', 'ai-lab', 5, 600, 700, 'Lab-3'),
    slot('fri-dsa', 'dsa', 5, 720, 780, 'AB1-204'),
  ],
};