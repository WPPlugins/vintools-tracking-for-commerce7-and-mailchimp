import { __ } from '@wordpress/i18n';
import { createInterpolateElement } from '@wordpress/element';
import { ExternalLink } from '@wordpress/components';

const SITE_TRACKING_URL =
	'https://mailchimp.com/help/mailchimp-site-tracking-pixel-integration-guidance/';

export default function Intro() {
	return (
		<div className="vtcm-intro">
			<p>
				{ createInterpolateElement(
					__(
						'This plugin sends your Commerce7 store’s activity to the <a>Mailchimp site tracking pixel</a>. It lets Mailchimp see which products and collections your customers view, what they add to their cart, and when they start checkout.',
						'vintools-tracking-for-commerce7-and-mailchimp'
					),
					{ a: <ExternalLink href={ SITE_TRACKING_URL } /> }
				) }
			</p>
			<p>
				{ __(
					'To get started, paste your Mailchimp site tracking code below and choose which events to send. Activity is matched to a contact once a customer logs in or enters their email at checkout, so it builds up over time.',
					'vintools-tracking-for-commerce7-and-mailchimp'
				) }
			</p>
		</div>
	);
}
