'use client';
import { useEffect, useRef, useState } from 'react';
import { idleMs, idleState } from '@/lib/idle';

function deadline() {
  return Number(document.cookie.match(/(?:^|; *)skill-until=(\d+)/)?.[1] ?? 0);
}

export default function IdleGuard({children}:{children:React.ReactNode}) {
  const modal = useRef<HTMLDialogElement>(null);
  const renew = useRef<() => void>(()=>{});
  const [seconds, setSeconds] = useState(0);
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(()=>{
    let stopped = false;
    let pending = false;
    let lastAttempt = 0;
    const dialog = modal.current;
    function expire() {
      if (stopped) return;
      stopped = true;
      setLocked(true);
      void fetch('/api/logout',{method:'POST',keepalive:true,signal:AbortSignal.timeout(4000)})
        .catch(()=>undefined).finally(()=>location.replace('/?expired=1'));
    }
    function check() {
      if (stopped) return;
      const remaining = deadline()-Date.now();
      const state = idleState(remaining);
      if (state === 'expired') return expire();
      if (state === 'warning') {
        setSeconds(Math.ceil(remaining/1000));
        if (!dialog?.open) dialog?.showModal();
      } else if (dialog?.open) dialog.close();
    }
    async function extend(explicit:boolean) {
      if (stopped || pending) return;
      const remaining = deadline()-Date.now();
      if (remaining<=0) return expire();
      // Passive page refreshes and polling never count as activity.
      if (!explicit && (idleState(remaining)==='warning' || remaining>idleMs-30000 || Date.now()-lastAttempt<5000)) return;
      pending = true;
      lastAttempt = Date.now();
      setSaving(true);
      try {
        const response = await fetch('/api/activity',{method:'POST',signal:AbortSignal.timeout(8000)});
        if (stopped) return;
        if (response.status===401) return expire();
        if (!response.ok) throw new Error();
        setError('');
        check();
      } catch {
        setError('Could not extend your session. Check your connection and retry.');
      } finally {
        pending=false;
        setSaving(false);
      }
    }
    renew.current=()=>void extend(true);
    const active=(event:Event)=>{if(event.isTrusted) void extend(false)};
    const events=['pointerdown','keydown','wheel','touchstart','input'];
    events.forEach(key=>window.addEventListener(key,active,{passive:true,capture:true}));
    document.addEventListener('visibilitychange',check);
    window.addEventListener('pageshow',check);
    const timer=window.setInterval(check,1000);
    check();
    return ()=>{
      stopped=true;
      window.clearInterval(timer);
      events.forEach(key=>window.removeEventListener(key,active,true));
      document.removeEventListener('visibilitychange',check);
      window.removeEventListener('pageshow',check);
    };
  },[]);

  if (locked) return <main className="center" role="status">Session expired. Signing out…</main>;
  return <>
    {children}
    <dialog ref={modal} className="card idle-warning" aria-labelledby="idle-title" onCancel={e=>e.preventDefault()}>
      <h2 id="idle-title">Still working?</h2>
      <p>After 15 minutes of inactivity, Skill360 signs you out. You have {seconds} seconds left. Unsaved changes will be lost.</p>
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={saving} onClick={()=>renew.current()}>{saving?'Extending…':'Stay signed in'}</button>
    </dialog>
  </>;
}
