import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readReport, reportFormTemplate, localDateTimeValue } from '../js/views/reportForm.js';
import { assignmentCard } from '../js/views/rangerView.js';
import { publicStatusLabel } from '../js/views/localUserView.js';

test('readReport sends only the fields that were filled in', () => {
  const body = readReport({ threatType: 'FIRE', description: '  Smoke over the ridge ', sectorId: '', landmark: '',
    observedAt: '2026-12-15T09:30', latitude: '', longitude: '' });
  assert.deepEqual(Object.keys(body).sort(), ['description', 'observedAt', 'threatType']);
  assert.equal(body.description, 'Smoke over the ridge');
  assert.ok(body.observedAt.endsWith('Z'));
});

test('readReport adds the GPS position as numbers when the button was used', () => {
  const body = readReport({ threatType: 'MINING', description: 'Pits', sectorId: 'sec_atewa_n', landmark: 'Old bridge',
    observedAt: '2026-12-15T09:30', latitude: '6.2', longitude: '-0.57', locationAccuracyM: '12' });
  assert.equal(body.latitude, 6.2);
  assert.equal(body.locationSource, 'GPS');
  assert.equal(body.locationAccuracyM, 12);
  assert.equal(body.sectorId, 'sec_atewa_n');
});

test('local users must choose an area; rangers may leave it out', () => {
  assert.match(reportFormTemplate({ requireSector: true }).value, /name="sectorId" required/);
  assert.doesNotMatch(reportFormTemplate().value, /name="sectorId" required/);
});

test('report text is escaped in the ranger\'s assignment card', () => {
  const card = assignmentCard({ id: 'asg_1', status: 'ASSIGNED', incident: { id: 'inc_1', threatType: 'MINING', status: 'ASSIGNED',
    version: 2, summary: '<img src=x onerror=alert(1)>', observedAt: '2026-12-15T09:30:00Z', locationFlag: 'OK' } }).value;
  assert.doesNotMatch(card, /<img src=x/);
  assert.match(card, /data-action="start" data-version="2"/);
});

test('the findings form appears only when the case is in progress', () => {
  const make = (status) => assignmentCard({ id: 'a', status, incident: { id: 'i', threatType: 'FIRE', status, version: 3,
    summary: 's', observedAt: '2026-12-15T09:30:00Z', locationFlag: 'OK' } }).value;
  assert.match(make('IN_PROGRESS'), /findings-form/);
  assert.doesNotMatch(make('ASSIGNED'), /findings-form/);
});

test('helpers: local date-time value and public progress words', () => {
  assert.equal(localDateTimeValue(new Date(2026, 11, 5, 8, 3)), '2026-12-05T08:03');
  assert.equal(publicStatusLabel('UNDER_INVESTIGATION'), 'Being checked by rangers');
});
