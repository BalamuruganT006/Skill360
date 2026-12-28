import {describe,it,expect} from 'vitest';
import {practiceDays,practiceMetrics,practiceGroups} from './practice';
import {indiaDate} from './self-study';

describe('Self-study insights',()=>{
 it('uses India dates across the UTC day boundary and skips invalid timestamps',()=>{
  expect(indiaDate(new Date('2026-12-31T18:30:00Z'))).toBe('2027-01-01');
  expect(indiaDate(new Date('invalid'))).toBe('');
 });
 it('fills missing dates and counts multiple platforms once per day',()=>{
  const days=practiceDays([
   {activity_date:'2026-12-31',minutes:20,problems:1},
   {activity_date:'2026-12-31',minutes:10,problems:2},
   {activity_date:'2027-01-01',minutes:0,problems:1},
   {activity_date:'2027-01-02',minutes:60,problems:2}
  ],'2027-01-01');
  expect(days.length).toBe(84);
  expect(practiceMetrics(days.slice(-30),30)).toEqual({minutes:30,active:2,best:2,met:1,goal:900,consistency:7});
  expect(practiceMetrics(practiceDays([],'2027-01-01'),30).active).toBe(0);
 });
 it('excludes unmatched learners and any record outside the directory',()=>{
  const directory=[1,2].map(user_id=>({user_id,roll:String(user_id),profile:{name:'Test'},semester:3,section:'A'}));
  const rows=practiceGroups(directory,[{student_id:2,minutes:10,problems:1},{student_id:3,minutes:60,problems:1}]);
  expect(rows.map(r=>r.student_id)).toEqual([2]);
  expect(rows[0].year).toBe('Year 2');
 });
});
