const icons:Record<string,string>={
 Overview:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 Students:'M2 8l10-5 10 5-10 5z M6 11v6q6 5 12 0v-6 M22 8v8',
 Faculty:'M3 21v-3a5 5 0 015-5h3a5 5 0 015 5v3 M13 7a4 4 0 11-8 0 4 4 0 018 0 M17 4q5 3 0 6 M18 14q4 1 3 7',
 'Analytics & reports':'M3 3v18h18M8 16v-5m5 5V5m5 11V9',
 'Self-study':'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
 'Coding contests':'M7 6l-6 6 6 6m10-12 6 6-6 6M14 3l-4 18',
 Assessments:'M8 4H4v18h16V4h-4M8 2h8v5H8z M8 14l3 3 5-6',
 Achievements:'M18 9a6 6 0 11-12 0 6 6 0 0112 0 M8 14l-2 8 6-3 6 3-2-8',
 'Verified profiles':'M12 2l9 4v6q0 6-9 10-9-4-9-10V6z M8 12l3 3 5-6',
 'Change password':'M4 10h16v11H4z M7 10V7a5 5 0 0110 0v3M12 14v3'
};
export function Icon({name}:{name:string}){
 return <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]}/></svg>
}
export function Brand(){
 return <strong className="wordmark"><svg aria-hidden="true" width="34" height="34" viewBox="0 0 36 36" fill="none" strokeWidth="6" strokeLinecap="round"><path stroke="#b7afff" d="M5 27V17M16 27V10"/><path stroke="#ffad72" d="M27 27V5"/></svg>Skill360</strong>
}
export function Summit(){
 return <svg className="summit" aria-hidden="true" viewBox="0 0 480 240" fill="none">
 <circle cx="316" cy="105" r="76" fill="#ffb475"/>
 <path d="M0 206L127 90l172 150H0Z" fill="#645cc1"/>
 <path d="M134 240L378 97l102 74v69Z" fill="#867ce8"/>
 <path d="M0 240L215 127l194 113Z" fill="#a89dff"/>
 <path d="M103 240v-27h50v-29h50v-29h50v-29h50V97h50v143Z" fill="#f4eeff"/>
 <path d="M353 97l127 62v81H353z" fill="#5346af"/>
 <path d="M326 97V26" stroke="white" strokeWidth="3"/>
 <path d="M327 26q18-11 42 0t44 0v36q-20 11-44 0t-42 0z" fill="#ff774e"/>
 <path stroke="white" strokeWidth="2" d="M100 49h20m-10-10v20M204 85h14m-7-7v14M439 96h12m-6-6v12"/>
 </svg>
}