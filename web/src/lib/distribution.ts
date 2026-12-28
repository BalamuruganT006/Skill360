export type Measure = readonly [label: string, value: number];

// Keep small screens readable without dropping any part of the total.
export function groupTotals<T>(rows: readonly T[], label: (row:T)=>string, weight: (row:T)=>number = ()=>1): Measure[] {
  const groups = new Map<string,number>();
  for (const row of rows) {
    const key = label(row).trim() || 'Unspecified';
    groups.set(key, (groups.get(key) ?? 0) + Number(weight(row)));
  }
  const ranked = [...groups].sort((a,b)=>b[1]-a[1] || a[0].localeCompare(b[0]));
  if (ranked.length <= 5) return ranked;
  const rest = ranked.slice(4);
  return [...ranked.slice(0,4), [`Remaining ${rest.length} groups`, rest.reduce((sum,item)=>sum+item[1],0)]];
}

export function reviewTotals(approved:number, pending:number, rejected:number): Measure[] {
  return [['Verified',approved],['Pending review',pending],['Needs revision',rejected]];
}
