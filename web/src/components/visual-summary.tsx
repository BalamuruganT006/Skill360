import type {Measure} from '@/lib/distribution';

type Props = {
  title: string;
  unit: string;
  values: readonly Measure[];
  variant?: 'ring' | 'bars';
  palette?: 'review' | 'default';
};

const colors = {
  default: ['var(--violet)','var(--teal)','var(--gold)','var(--rose)','var(--slate)'],
  review: ['var(--teal)','var(--gold)','var(--rose)']
};

export default function VisualSummary({title,unit,values,variant='ring',palette='default'}:Props) {
  const total = values.reduce((sum,[,value])=>sum+value,0);
  const series = values.map(([label,value],i)=>({
    label,value,color:colors[palette][i%colors[palette].length],
    share:total ? value*100/total : 0
  }));
  return <section className="card visual-summary" aria-label={title}>
    <h3>{title}</h3>
    {!total ? <p className="visual-empty">No {unit} to display for this selection.</p> :
    <div className={variant==='ring'?'visual-ring-layout':'visual-bars'}>
      {variant==='ring' ? <div className="exec-ring">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          {series.map(({color,share},i)=><circle key={i} cx="60" cy="60" r="50" pathLength="100"
            fill="none" stroke={color} strokeWidth="13" strokeDasharray={share+' 100'}
            strokeDashoffset={-series.slice(0,i).reduce((sum,item)=>sum+item.share,0)}/>)}
        </svg>
        <div><strong>{total.toLocaleString('en-IN')}</strong><small>{unit}</small></div>
      </div> : <small>{total.toLocaleString('en-IN')} {unit}</small>}
      <ul>{series.map(({label,value,color,share},i)=><li key={i}>
        <div><i aria-hidden="true" style={{background:color}}/><span>{label}</span>
          <b>{value.toLocaleString('en-IN')}</b>
          <small>{share>0 && share<1?'<1':Math.round(share)}%</small>
        </div>
        {variant==='bars'&&<div className="visual-track" aria-hidden="true"><span style={{width:share+'%',background:color}}/></div>}
      </li>)}</ul>
    </div>}
  </section>;
}
