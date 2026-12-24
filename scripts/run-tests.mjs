import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkDataRules,
  checkStatsConsistency,
  computeDataStats,
  extractYear,
  newBlockingIssues,
} from '../src/utils/dataRules.mjs';

const validMembers = () => [
  {
    id: 'D1_001',
    ho_ten: 'CỤ TỔ',
    doi: 1,
    vai_tro: 'xuat_dinh',
    trang_thai: 'da_mat',
    nam_sinh: '1950',
    ngay_mat: '2000',
    id_bo: '',
    id_me: '',
    id_chong: '',
    ghi_chu: '',
  },
  {
    id: 'D2_001',
    ho_ten: 'CON TRAI',
    doi: 2,
    vai_tro: 'xuat_dinh',
    trang_thai: 'da_mat',
    nam_sinh: '1980',
    ngay_mat: '2020',
    id_bo: 'D1_001',
    id_me: '',
    id_chong: '',
    ghi_chu: '',
  },
];

test('valid family branch passes genealogy rules', () => {
  const result = checkDataRules(validMembers(), { nowYear: 2026 });
  assert.deepEqual(result.issues, []);
  assert.equal(result.stats.total, 2);
});

test('duplicate member IDs are blocked by R1', () => {
  const members = validMembers();
  members.push({ ...members[1], ho_ten: 'BẢN GHI TRÙNG' });
  const result = checkDataRules(members, { nowYear: 2026 });
  assert.ok(result.issues.some((issue) => issue.rule === 'R1' && issue.level === 'block'));
});

test('missing parent references are blocked by R2', () => {
  const members = validMembers();
  members[1].id_bo = 'NOT_FOUND';
  const result = checkDataRules(members, { nowYear: 2026 });
  assert.ok(result.issues.some((issue) => issue.rule === 'R2' && issue.level === 'block'));
});

test('parent-child cycles are blocked by R7', () => {
  const members = validMembers();
  members[0].id_bo = members[1].id;
  const result = checkDataRules(members, { nowYear: 2026 });
  assert.ok(result.issues.some((issue) => issue.rule === 'R7' && issue.level === 'block'));
});

test('statistics are calculated from member rows and mismatches are blocked', () => {
  const members = validMembers();
  assert.deepEqual(computeDataStats(members), {
    total: 2,
    alive: 0,
    dead: 2,
    martyrs: 0,
    generations: 2,
  });
  const issues = checkStatsConsistency(members, { total: 3, alive: 0, dead: 2 });
  assert.equal(issues.length, 1);
  assert.equal(issues[0].rule, 'R8');
  assert.equal(issues[0].level, 'block');
});

test('only newly introduced blocking issues are returned', () => {
  const before = validMembers();
  const after = validMembers();
  after[1].id_bo = 'NOT_FOUND';
  const issues = newBlockingIssues(before, after, { nowYear: 2026 });
  assert.ok(issues.some((issue) => issue.rule === 'R2'));
  assert.equal(newBlockingIssues(after, after, { nowYear: 2026 }).length, 0);
});

test('year extraction handles date strings and empty values', () => {
  assert.equal(extractYear('12/03/1980'), 1980);
  assert.equal(extractYear('chưa rõ'), null);
});
