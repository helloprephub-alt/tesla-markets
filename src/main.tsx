import { Component, StrictMode, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import './brand-logo-restore.css';
import './admin-premium.css';

class AppErrorBoundary extends Component<{children:ReactNode},{hasError:boolean;message:string}> {
  state = { hasError:false, message:'' };
  static getDerivedStateFromError(error:Error) {
    return { hasError:true, message:error instanceof Error ? error.message : 'Unexpected application error' };
  }
  componentDidCatch(error:Error, info:ErrorInfo) {
    console.error('[Tesla Markets] Application render failure', error, info.componentStack);
  }
  render() {
    if (this.state.hasError) return <main style={{minHeight:'100vh',display:'grid',placeItems:'center',padding:24,background:'#101820',color:'#fff',fontFamily:'Arial,sans-serif'}}>
      <section style={{maxWidth:480,textAlign:'center'}}>
        <p style={{letterSpacing:'.18em',fontSize:12,color:'#e82127'}}>TESLA MARKETS</p>
        <h1 style={{fontSize:28}}>We’re restoring your experience.</h1>
        <p style={{color:'#c4cbd0',lineHeight:1.6}}>A page could not start correctly. Your account and saved information have not been changed. Retry the page, or view the technical detail to help diagnose the issue.</p>
        <details style={{margin:'18px 0',textAlign:'left',color:'#c4cbd0'}}>
          <summary style={{cursor:'pointer'}}>Technical details</summary>
          <pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',fontSize:12,marginTop:10}}>{this.state.message || 'No error message was provided by the browser.'}</pre>
        </details>
        <button onClick={()=>{
          try {
            for(let index=sessionStorage.length-1;index>=0;index--){
              const key=sessionStorage.key(index);
              if(key?.startsWith('tm-chunk-recovery-attempt'))sessionStorage.removeItem(key);
            }
          } catch {}
          try {
            const url=new URL(window.location.href);
            url.searchParams.delete('tm_chunk_retry');
            window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
          } catch {}
          window.location.reload();
        }} style={{padding:'13px 22px',border:0,borderRadius:5,background:'#e82127',color:'#fff',fontWeight:700}}>Retry loading</button>
      </section>
    </main>;
    return this.props.children;
  }
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(error => {
      console.error('[Tesla Markets] Service worker registration failed', error);
    });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary><App /></AppErrorBoundary>
  </StrictMode>
);
