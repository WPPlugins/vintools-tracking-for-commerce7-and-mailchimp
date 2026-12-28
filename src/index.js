import { createRoot } from '@wordpress/element';
import SettingsPage from './settings-page';
import './style.css';

const root = document.getElementById( 'vtcm-root' );
if ( root ) {
	createRoot( root ).render( <SettingsPage /> );
}
