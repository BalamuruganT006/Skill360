import {describe,expect,it} from 'vitest';
import {groupTotals,reviewTotals} from './distribution';

describe('visual summary data',()=>{
  it('handles an empty selection',()=>{
    expect(groupTotals([],String)).toEqual([]);
  });
  it('sums weights by group and preserves unknown labels',()=>{
    const logs=[{name:'A',minutes:10},{name:'A',minutes:15},{name:'',minutes:4}];
    expect(groupTotals(logs,r=>r.name,r=>r.minutes)).toEqual([['A',25],['Unspecified',4]]);
  });
  it('preserves the total with more than five groups',()=>{
    const result=groupTotals(['A','A','B','C','D','E','F'],String);
    expect(result.length).toEqual(5);
    expect(result.reduce((sum,r)=>sum+r[1],0)).toEqual(7);
  });
  it('keeps review status counts in legend order',()=>{
    expect(reviewTotals(7,2,1)).toEqual([['Verified',7],['Pending review',2],['Needs revision',1]]);
  });
});
