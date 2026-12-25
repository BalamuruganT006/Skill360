'use client';
export default function ErrorPage({reset}:{reset:()=>void}){return <main className="center"><section className="card"><h1>Unable to load this page</h1><p>Please retry. If the issue continues, contact the department administrator.</p><button className="primary" onClick={reset}>Try again</button></section></main>}
