'use client';
import {Component,type ReactNode} from 'react';

export default class StudyBoundary extends Component<{children:ReactNode}> {
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true}}
 render(){
  if(!this.state.failed)return this.props.children;
  return <section role="alert" className="card">
   <h2>Self-study could not open</h2>
   <p>Try again or reload to get the latest version. You can still use the other pages.</p>
   <button className="primary" onClick={()=>this.setState({failed:false})}>Retry Self-study</button>
   <button onClick={()=>location.reload()}>Reload website</button>
  </section>;
 }
}
