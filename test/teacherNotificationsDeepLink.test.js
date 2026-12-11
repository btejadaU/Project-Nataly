import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inferNotificationType, mapNotification } from '../src/context/appDataMappers.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test('inferNotificationType: identifies LECTURA_CONFIRMADA from confirmation notifications', () => {
  const notif = {
    id: 'notif-1',
    title: 'Lectura confirmada: Zelda - Prueba 3',
    message: 'El acudiente de Zelda (Ashley Garzón) confirmó la lectura y firma de la calificación en "Prueba 3" (Estadistica y analisis).',
    assignment_id: 'task-33',
    student_id: 'student-zelda',
    recipient_id: 'teacher-1'
  };

  assert.equal(inferNotificationType(notif), 'LECTURA_CONFIRMADA');

  const mapped = mapNotification(notif);
  assert.equal(mapped.tipo, 'LECTURA_CONFIRMADA');
  assert.equal(mapped.taskId, 'task-33');
  assert.equal(mapped.studentId, 'student-zelda');
});

test('TeacherDashboard: deep-linking opens TeacherGradingModal and sets highlightedStudentId on LECTURA_CONFIRMADA', () => {
  const dashboardPath = path.resolve(__dirname, '../src/components/docente/PanelDocente.jsx');
  const content = fs.readFileSync(dashboardPath, 'utf-8');

  assert.equal(
    content.includes("activeDeepLink.tipo === 'LECTURA_CONFIRMADA'"),
    true,
    'TeacherDashboard should handle LECTURA_CONFIRMADA deep-links'
  );
  assert.equal(
    content.includes('setGradingTaskId(targetTask.id)'),
    true,
    'TeacherDashboard should open TeacherGradingModal with targetTask.id'
  );
  assert.equal(
    content.includes('setHighlightedStudentId(activeDeepLink.studentId || null)'),
    true,
    'TeacherDashboard should highlight the student from the notification'
  );
});

test('TeacherGradingModal: displays accepted grades counter, Nota aceptada badge, and highlighted student row', () => {
  const modalPath = path.resolve(__dirname, '../src/components/docente/ModalCalificacionDocente.jsx');
  const content = fs.readFileSync(modalPath, 'utf-8');

  assert.equal(
    content.includes('notas aceptadas'),
    true,
    'TeacherGradingModal should display global counter of accepted grades'
  );
  assert.equal(
    content.includes('Nota aceptada'),
    true,
    'TeacherGradingModal should display Nota aceptada badge for confirmed students'
  );
  assert.equal(
    content.includes('Pendiente de firma'),
    true,
    'TeacherGradingModal should indicate Pendiente de firma for notified unconfirmed students'
  );
  assert.equal(
    content.includes('highlightedStudentId === student.id'),
    true,
    'TeacherGradingModal should highlight the deep-linked student card'
  );
});

