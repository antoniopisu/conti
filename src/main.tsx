import { render } from 'preact';
import { App } from './app';
import { init } from './store';
import { registerServiceWorker } from './sw-client';
import './styles.css';

render(<App />, document.getElementById('app')!);
init();
registerServiceWorker();
