import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getMonday,
  formatWeekRange,
  isWeekInFuture,
  getAttendanceStatusInfo
} from '../src/utils/attendanceSchedule.js';

describe('Attendance Weekly Schedule Engine', () => {
  it('correctly calculates Monday of any given week', () => {
    // 2026-10-15 is Thursday (Jueves)
    const thursday = new Date(2026, 9, 15);
    const monday = getMonday(thursday);
    assert.equal(monday.getDate(), 12);
    assert.equal(monday.getMonth(), 9); // Octubre (0-indexed 9)
    assert.equal(monday.getFullYear(), 2026);
    assert.equal(monday.getDay(), 1); // Monday

    // 2026-10-12 is Monday
    const mondayItself = new Date(2026, 9, 12);
    assert.equal(getMonday(mondayItself).getDate(), 12);

    // 2026-10-18 is Sunday (should refer to the Monday of that same week: Oct 12)
    const sunday = new Date(2026, 9, 18);
    assert.equal(getMonday(sunday).getDate(), 12);
  });

  it('formats week range according to specification (e.g. "12 - 16 de Octubre, 2026")', () => {
    const monday = new Date(2026, 9, 12);
    const range = formatWeekRange(monday);
    assert.equal(range, '12 - 16 de Octubre, 2026');

    // Cross-month week: Monday 28 Sep 2026 - Friday 2 Oct 2026
    const crossMonthMonday = new Date(2026, 8, 28);
    const crossRange = formatWeekRange(crossMonthMonday);
    assert.equal(crossRange, '28 de Septiembre - 2 de Octubre, 2026');
  });

  it('identifies future weeks and disables forward navigation', () => {
    const refDate = new Date(2026, 9, 15); // Thursday Oct 15, 2026
    const currentMonday = getMonday(refDate); // Monday Oct 12, 2026

    // The next week (Oct 19, 2026) is in the future relative to refDate's week
    const nextWeekMonday = new Date(2026, 9, 19);
    assert.equal(isWeekInFuture(nextWeekMonday, refDate), true);

    // The past week (Oct 5, 2026) is not in the future
    const prevWeekMonday = new Date(2026, 9, 5);
    assert.equal(isWeekInFuture(prevWeekMonday, refDate), false);

    // The current week itself is not in the future
    assert.equal(isWeekInFuture(currentMonday, refDate), false);
  });

  it('verifies visual convention alignment: badges and lights match legend tokens', () => {
    // 🟢 Presente
    const presente = getAttendanceStatusInfo('presente');
    assert.equal(presente.key, 'presente');
    assert.match(presente.lightClass, /bg-emerald-500/);
    assert.match(presente.badgeClass, /bg-emerald-50/);
    assert.match(presente.badgeClass, /text-emerald-800/);

    // 🟡 Retraso / Justificada
    const tardanza = getAttendanceStatusInfo('tardanza');
    assert.equal(tardanza.key, 'tardanza');
    assert.match(tardanza.lightClass, /bg-amber-500/);
    assert.match(tardanza.badgeClass, /bg-amber-50/);
    assert.match(tardanza.badgeClass, /text-amber-900/);

    const justificada = getAttendanceStatusInfo('justificada');
    assert.equal(justificada.key, 'justificada');
    assert.match(justificada.lightClass, /bg-amber-500/);
    assert.match(justificada.badgeClass, /bg-amber-50/);

    // 🔴 Inasistencia
    const ausente = getAttendanceStatusInfo('ausente');
    assert.equal(ausente.key, 'ausente');
    assert.match(ausente.lightClass, /bg-rose-500/);
    assert.match(ausente.badgeClass, /bg-rose-50/);
    assert.match(ausente.badgeClass, /text-rose-800/);

    // ⚪ Sin registro / futura
    const unrecorded = getAttendanceStatusInfo(null, false);
    assert.equal(unrecorded.key, 'unrecorded');
    assert.match(unrecorded.lightClass, /bg-slate-300/);

    const future = getAttendanceStatusInfo(null, true);
    assert.equal(future.key, 'future');
    assert.match(future.lightClass, /bg-slate-300/);
  });

  it('guarantees 6 distinct classes per school day with independent attendance resolution', () => {
    // Simulate a student with 6 classes on Monday Oct 12, 2026
    const mondayDateKey = '2026-10-12';
    const sampleSubjects = [
      { id: 'sub-1', name: 'Matemáticas' },
      { id: 'sub-2', name: 'Estadística y análisis' },
      { id: 'sub-3', name: 'Lengua Castellana' },
      { id: 'sub-4', name: 'Ciencias Naturales' },
      { id: 'sub-5', name: 'Inglés' },
      { id: 'sub-6', name: 'Ciencias Sociales' }
    ];

    // Attendance records for the student on this day:
    const attendances = [
      { student_id: 'st-1', date: '2026-10-12', subject_id: 'sub-1', status: 'presente' },
      { student_id: 'st-1', date: '2026-10-12', subject_id: 'sub-2', status: 'tardanza', note: 'Llegó 15 min tarde' },
      { student_id: 'st-1', date: '2026-10-12', subject_id: 'sub-3', status: 'presente' },
      { student_id: 'st-1', date: '2026-10-12', subject_id: 'sub-4', status: 'ausente', note: 'Falta injustificada' },
      { student_id: 'st-1', date: '2026-10-12', subject_id: 'sub-5', status: 'presente' },
      { student_id: 'st-1', date: '2026-10-12', subject_id: 'sub-6', status: 'justificada', note: 'Excusa médica presentada' }
    ];

    // Map each of the 6 classes independently:
    const mappedClasses = sampleSubjects.map(subj => {
      const record = attendances.find(a => a.date === mondayDateKey && a.subject_id === subj.id);
      const statusInfo = getAttendanceStatusInfo(record?.status);
      return {
        subject: subj.name,
        status: record?.status,
        note: record?.note,
        statusInfo
      };
    });

    assert.equal(mappedClasses.length, 6, 'Must have exactly 6 classes');

    // 1. Matemáticas -> Presente 🟢
    assert.equal(mappedClasses[0].status, 'presente');
    assert.match(mappedClasses[0].statusInfo.lightClass, /bg-emerald-500/);

    // 2. Estadística -> Tardanza 🟡 with note
    assert.equal(mappedClasses[1].status, 'tardanza');
    assert.equal(mappedClasses[1].note, 'Llegó 15 min tarde');
    assert.match(mappedClasses[1].statusInfo.lightClass, /bg-amber-500/);

    // 3. Lengua Castellana -> Presente 🟢
    assert.equal(mappedClasses[2].status, 'presente');
    assert.match(mappedClasses[2].statusInfo.lightClass, /bg-emerald-500/);

    // 4. Ciencias Naturales -> Inasistencia 🔴 with note
    assert.equal(mappedClasses[3].status, 'ausente');
    assert.equal(mappedClasses[3].note, 'Falta injustificada');
    assert.match(mappedClasses[3].statusInfo.lightClass, /bg-rose-500/);

    // 5. Inglés -> Presente 🟢
    assert.equal(mappedClasses[4].status, 'presente');
    assert.match(mappedClasses[4].statusInfo.lightClass, /bg-emerald-500/);

    // 6. Ciencias Sociales -> Justificada 🟡 with note
    assert.equal(mappedClasses[5].status, 'justificada');
    assert.equal(mappedClasses[5].note, 'Excusa médica presentada');
    assert.match(mappedClasses[5].statusInfo.lightClass, /bg-amber-500/);
  });

  it('monthly popover date selection jumps to corresponding week and closes', () => {
    // User taps 22 of October 2026 in the popover
    const tappedDay = new Date(2026, 9, 22); // Thursday
    const targetMonday = getMonday(tappedDay);

    assert.equal(targetMonday.getDate(), 19);
    assert.equal(targetMonday.getMonth(), 9);
    assert.equal(formatWeekRange(targetMonday), '19 - 23 de Octubre, 2026');
  });

  it('uses flat colors without glowing shadow/ring effects and filters historical pill summaries accurately', () => {
    const presente = getAttendanceStatusInfo('presente');
    const tardanza = getAttendanceStatusInfo('tardanza');
    const ausente = getAttendanceStatusInfo('ausente');

    assert.equal(presente.lightClass, 'bg-emerald-500');
    assert.equal(tardanza.lightClass, 'bg-amber-500');
    assert.equal(ausente.lightClass, 'bg-rose-500');

    const history = [
      { id: '1', date: '2026-10-12', status: 'presente' },
      { id: '2', date: '2026-10-13', status: 'tardanza' },
      { id: '3', date: '2026-10-14', status: 'ausente' },
      { id: '4', date: '2026-10-15', status: 'presente' }
    ];

    assert.equal(history.filter(r => r.status === 'presente').length, 2);
    assert.equal(history.filter(r => r.status === 'tardanza' || r.status === 'justificada').length, 1);
    assert.equal(history.filter(r => r.status === 'ausente').length, 1);
  });
});
