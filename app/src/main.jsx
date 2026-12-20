import React from 'react';
import { createRoot } from 'react-dom/client';
import { AsentumProvider } from '@asentum/connect';
import App from './App.jsx';
import './styles.css';
import { RPC } from './config.js';

class Boundary extends React.Component {
  constructor(p) { super(p); this.state = { err: null }; }
  static getDerivedStateFromError(err) { return { err }; }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div className="page"><div className="crash">
        <h1>The lantern flickered out.</h1>
        <p>Something in the page broke while reading the Asentum testnet: {String(this.state.err.message || this.state.err)}</p>
        <button className="primary" onClick={() => location.reload()}>Reload the page</button>
      </div></div>
    );
  }
}

createRoot(document.getElementById('root')).render(
  <Boundary>
    <AsentumProvider rpc={RPC} dappName="Quantum Lantern" telegramBot="AsentumBot">
      <App />
    </AsentumProvider>
  </Boundary>
);
