import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import { ErrorBoundary } from './components/Notice';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
/*
  The boundary is outside StrictMode, not inside it.

  StrictMode deliberately re-runs render to surface impure components, and in
  development it re-throws a caught error after the boundary has handled it so
  that it still reaches the console and the overlay. Inside, that is fine. What
  matters is that in production nothing can get past this and leave a visitor
  looking at an empty <div id="root"> with no explanation — which is what
  happened before, and which reads as a site that has been taken down rather than
  one that has hit a bug.
*/
root.render(
  <ErrorBoundary>
    <React.StrictMode>
      <App />
    </React.StrictMode>
  </ErrorBoundary>
);
