import { __ } from '@wordpress/i18n';
import {
	useState,
	useEffect,
	createInterpolateElement,
} from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';
import {
	ExternalLink,
	Card,
	CardHeader,
	CardBody,
	TextareaControl,
	ToggleControl,
	Button,
	Notice,
	Spinner,
} from '@wordpress/components';
import Intro from './intro';

const SETTINGS_OPTION = 'vtcm_settings';
const APP_ADMIN_URL =
	'https://admin.platform.commerce7.com/marketing/app/mailchimp/86ba7352-9344-4e42-8307-0eb85a24f1c6';
// Same pattern as the PHP sanitizer: the URL on its own or inside the pasted snippet
const SCRIPT_URL = /https:\/\/chimpstatic\.com\/[A-Za-z0-9_\-./]+\.js/;

export default function SettingsPage() {
	const [ savedSettings, setSavedSettings ] = useState( null );
	const [ settings, setSettings ] = useState( null );
	const [ saving, setSaving ] = useState( false );
	const [ notice, setNotice ] = useState( null );
	const [ scriptError, setScriptError ] = useState( false );

	const loadSettings = ( response ) => {
		setSavedSettings( response[ SETTINGS_OPTION ] );
		setSettings( response[ SETTINGS_OPTION ] );
	};

	const showError = ( fallbackMessage ) => ( error ) =>
		setNotice( {
			status: 'error',
			message: error.message || fallbackMessage,
		} );

	useEffect( () => {
		apiFetch( { path: '/wp/v2/settings' } )
			.then( loadSettings )
			.catch(
				showError(
					__(
						'Could not load settings.',
						'vintools-tracking-for-commerce7-and-mailchimp'
					)
				)
			);
	}, [] );

	const changed =
		settings &&
		JSON.stringify( settings ) !== JSON.stringify( savedSettings );

	const updateSetting = ( key ) => ( value ) => {
		if ( key === 'vtcm_site_script' ) {
			setScriptError( false );
		}
		setSettings( ( current ) => ( { ...current, [ key ]: value } ) );
	};

	const save = () => {
		// The server would silently blank code it doesn't recognize
		const code = ( settings.vtcm_site_script || '' ).trim();
		if ( code && ! SCRIPT_URL.test( code ) ) {
			setScriptError( true );
			setNotice( null );
			return;
		}
		setSaving( true );
		setNotice( null );
		apiFetch( {
			path: '/wp/v2/settings',
			method: 'POST',
			data: { [ SETTINGS_OPTION ]: settings },
		} )
			.then( ( response ) => {
				loadSettings( response );
				setNotice( {
					status: 'success',
					message: __(
						'Settings saved.',
						'vintools-tracking-for-commerce7-and-mailchimp'
					),
				} );
			} )
			.catch(
				showError(
					__(
						'Could not save settings.',
						'vintools-tracking-for-commerce7-and-mailchimp'
					)
				)
			)
			.finally( () => setSaving( false ) );
	};

	return (
		<div className="vtcm-app">
			<h1>
				{ __(
					'Vintools Onsite Tracking for Commerce7 and Mailchimp',
					'vintools-tracking-for-commerce7-and-mailchimp'
				) }
			</h1>

			<div className="vtcm-layout">
				<div className="vtcm-main">
					<Intro />

					{ notice && (
						<Notice
							status={ notice.status }
							onRemove={ () => setNotice( null ) }
						>
							{ notice.message }
						</Notice>
					) }

					{ ! settings && ! notice && <Spinner /> }

					{ settings && (
						<>
							<Card>
								<CardHeader>
									<strong>
										{ __(
											'Mailchimp account',
											'vintools-tracking-for-commerce7-and-mailchimp'
										) }
									</strong>
								</CardHeader>
								<CardBody>
									<TextareaControl
										__nextHasNoMarginBottom
										label={ __(
											'Mailchimp site tracking code',
											'vintools-tracking-for-commerce7-and-mailchimp'
										) }
										help={ createInterpolateElement(
											__(
												'Get your code from the <a>Mailchimp app in your Commerce7 admin</a>. Paste the snippet or its script URL.',
												'vintools-tracking-for-commerce7-and-mailchimp'
											),
											{
												a: (
													<ExternalLink
														href={ APP_ADMIN_URL }
													/>
												),
											}
										) }
										rows={ 4 }
										placeholder="https://chimpstatic.com/mcjs-connected/js/users/…/….js"
										value={
											settings.vtcm_site_script || ''
										}
										onChange={ updateSetting(
											'vtcm_site_script'
										) }
									/>
									{ scriptError && (
										<p className="vtcm-error" role="alert">
											{ __(
												'That doesn’t look like Mailchimp site tracking code. It should contain a chimpstatic.com script URL.',
												'vintools-tracking-for-commerce7-and-mailchimp'
											) }
										</p>
									) }
									<div className="vtcm-gap" />
									<ToggleControl
										__nextHasNoMarginBottom
										label={ __(
											'Load Mailchimp’s script on every page',
											'vintools-tracking-for-commerce7-and-mailchimp'
										) }
										help={ __(
											'Turn off if another plugin or your theme already adds it. The plugin also skips loading if it detects the script on the page.',
											'vintools-tracking-for-commerce7-and-mailchimp'
										) }
										checked={
											!! settings.vtcm_load_mailchimp
										}
										onChange={ updateSetting(
											'vtcm_load_mailchimp'
										) }
									/>
								</CardBody>
							</Card>

							<Card>
								<CardHeader>
									<strong>
										{ __(
											'Events to send',
											'vintools-tracking-for-commerce7-and-mailchimp'
										) }
									</strong>
								</CardHeader>
								<CardBody className="vtcm-stack">
									<ToggleControl
										__nextHasNoMarginBottom
										label={ __(
											'Viewed product',
											'vintools-tracking-for-commerce7-and-mailchimp'
										) }
										help={ __(
											'The product a customer is looking at.',
											'vintools-tracking-for-commerce7-and-mailchimp'
										) }
										checked={ !! settings.vtcm_view_item }
										onChange={ updateSetting(
											'vtcm_view_item'
										) }
									/>
									<ToggleControl
										__nextHasNoMarginBottom
										label={ __(
											'Viewed collection',
											'vintools-tracking-for-commerce7-and-mailchimp'
										) }
										help={ __(
											'The name of the collection a customer is browsing.',
											'vintools-tracking-for-commerce7-and-mailchimp'
										) }
										checked={
											!! settings.vtcm_view_item_list
										}
										onChange={ updateSetting(
											'vtcm_view_item_list'
										) }
									/>
									<ToggleControl
										__nextHasNoMarginBottom
										label={ __(
											'Added to cart',
											'vintools-tracking-for-commerce7-and-mailchimp'
										) }
										help={ __(
											'The product added, with its quantity.',
											'vintools-tracking-for-commerce7-and-mailchimp'
										) }
										checked={ !! settings.vtcm_add_to_cart }
										onChange={ updateSetting(
											'vtcm_add_to_cart'
										) }
									/>
									<ToggleControl
										__nextHasNoMarginBottom
										label={ __(
											'Viewed Cart',
											'vintools-tracking-for-commerce7-and-mailchimp'
										) }
										help={ __(
											'The items and total when a customer opens their cart.',
											'vintools-tracking-for-commerce7-and-mailchimp'
										) }
										checked={ !! settings.vtcm_view_cart }
										onChange={ updateSetting(
											'vtcm_view_cart'
										) }
									/>
									<ToggleControl
										__nextHasNoMarginBottom
										label={ __(
											'Started checkout',
											'vintools-tracking-for-commerce7-and-mailchimp'
										) }
										help={ __(
											'The items and total when a customer starts checkout.',
											'vintools-tracking-for-commerce7-and-mailchimp'
										) }
										checked={
											!! settings.vtcm_begin_checkout
										}
										onChange={ updateSetting(
											'vtcm_begin_checkout'
										) }
									/>
								</CardBody>
							</Card>

							<Card>
								<CardHeader>
									<strong>
										{ __(
											'Advanced & testing',
											'vintools-tracking-for-commerce7-and-mailchimp'
										) }
									</strong>
								</CardHeader>
								<CardBody className="vtcm-stack">
									<ToggleControl
										__nextHasNoMarginBottom
										label={ __(
											'Don’t track logged-in administrators',
											'vintools-tracking-for-commerce7-and-mailchimp'
										) }
										checked={
											!! settings.vtcm_exclude_admins
										}
										onChange={ updateSetting(
											'vtcm_exclude_admins'
										) }
									/>
									<ToggleControl
										__nextHasNoMarginBottom
										label={ __(
											'Debug mode',
											'vintools-tracking-for-commerce7-and-mailchimp'
										) }
										help={ __(
											'Logs every captured event and what was sent to Mailchimp in the browser console, and tracks admins so you can test.',
											'vintools-tracking-for-commerce7-and-mailchimp'
										) }
										checked={ !! settings.vtcm_debug }
										onChange={ updateSetting(
											'vtcm_debug'
										) }
									/>
								</CardBody>
							</Card>

							<div className="vtcm-actions">
								<Button
									variant="primary"
									__next40pxDefaultSize
									onClick={ save }
									isBusy={ saving }
									disabled={ saving || ! changed }
								>
									{ __(
										'Save changes',
										'vintools-tracking-for-commerce7-and-mailchimp'
									) }
								</Button>
							</div>
						</>
					) }
				</div>
			</div>
		</div>
	);
}
