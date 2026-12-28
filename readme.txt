=== Vintools Onsite Tracking for Commerce7 and Mailchimp ===
Contributors: vintools
Tags: commerce7, mailchimp, site tracking, winery, ecommerce
Requires at least: 6.6
Tested up to: 7.2
Requires PHP: 7.4
Stable tag: 1.0.0
License: GPLv3
License URI: https://www.gnu.org/licenses/gpl-3.0.html

Tells Mailchimp which wines customers view, add to cart, and take to checkout. Part of your subscription to our Mailchimp for Commerce7 app.

== Description ==

Your orders tell Mailchimp what customers bought. They don't say which wines a customer looked at first, or that they stopped at checkout.

This plugin captures that activity on your WordPress site and sends it to Mailchimp's site tracking, on the same contact as the orders and club tags our app already syncs.

**What you can do with it**

* **Browse follow-ups.** Start a flow when a customer views a wine, and fill your emails with the wines they recently viewed.
* **Segments by interest.** Reach customers who viewed a wine but didn't buy, or added one to their cart in the last 7 days.
* **Checkout follow-ups.** Start a flow when a customer reaches checkout.

**Five events from your store**

* **Viewed product**: the wine's name, price, SKU, image, link, and categories. Categories hold its product type, wine type, varietal, and collections.
* **Viewed collection**: the collection's name, like Current Releases.
* **Added to cart**: the wine they added, how many, and the line total.
* **Viewed Cart**: the items in the cart, with quantities and the total.
* **Started checkout**: the items in the cart, with quantities and the total.

Product IDs match the products our app syncs, so Mailchimp ties each view and cart to the right wine.

**How it works**

1. When a customer views a product or collection, adds to their cart, opens their cart, or starts checkout, the plugin picks up the ecommerce event on the page. These are the same events Google Analytics and Google Tag Manager use.
2. It looks the product up in Commerce7's public API to add its IDs, categories, and image.
3. It sends the event to Mailchimp's site tracking pixel.
4. When a customer logs in to your Commerce7 store, or enters their email at checkout, it identifies them to Mailchimp by email address.

You don't need to edit your theme or set up Google Tag Manager. The plugin loads your Mailchimp site script for you, or uses the one already on the page.

**What you need**

WordPress 6.6 or newer, a site that sells through Commerce7, and our [Mailchimp for Commerce7 app](https://www.vintools.co/integrations/commerce7-mailchimp/?utm_source=wp-plugin&utm_medium=readme&utm_campaign=vintools-tracking-for-commerce7-and-mailchimp) connected to your Mailchimp account. The plugin works only with our app, which turns on Mailchimp's site tracking pixel for your store.

**Good to know**

* Activity is sent as it happens, from the moment you add your tracking code. Earlier browsing isn't imported.
* Purchases aren't sent, because our app already syncs your orders.
* Mailchimp's pixel records page views on its own. Viewed Page and Viewed Cart are sent to Mailchimp but don't show in a contact's activity feed.
* Tracking runs in the customer's browser, so an ad blocker or privacy browser that blocks Mailchimp's script also blocks these events.
* The plugin doesn't read your cookie consent banner. If your site needs consent before tracking, check how your banner controls scripts.
* Logged-in administrators aren't tracked by default, so your own testing doesn't show up as customer activity.
* Mailchimp still labels its site tracking pixel beta, so it may change how it works.

This plugin is built and supported by [Vintools](https://www.vintools.co/?utm_source=wp-plugin&utm_medium=readme&utm_campaign=vintools-tracking-for-commerce7-and-mailchimp). It isn't affiliated with, endorsed by, or sponsored by Commerce7, Mailchimp, Intuit, or Bending Spoons. Commerce7 and Mailchimp are trademarks of their respective owners.

== Installation ==

1. Install this plugin from Plugins → Add New, then activate it.
2. In your Commerce7 admin, open the [Mailchimp app](https://admin.platform.commerce7.com/marketing/app/mailchimp/86ba7352-9344-4e42-8307-0eb85a24f1c6) and copy your Mailchimp site tracking code.
3. Go to Settings → Mailchimp Onsite Tracking and paste the code.
4. Choose which events to send. Save.
5. To check it's working, turn on Debug mode, view a product, add it to your cart, start checkout, and watch the browser console. Turn Debug mode off when you're done.

== Frequently Asked Questions ==

= Do I need the Mailchimp for Commerce7 app? =

Yes, for two reasons. Our app uses its connection to your Mailchimp account to turn on Mailchimp's site tracking pixel for your store. And the plugin sends the same Commerce7 product IDs our app syncs, so views and carts match the right product.

= What does the app add? =

The plugin shows Mailchimp what customers do on your site. Our app adds who they are: their orders and yearly spend, club status, delivery preference, customer tags, and more. You can follow up on a wine someone viewed and say something different to a club member than to a first-time visitor.

= Does it cost extra? =

No. The plugin is part of your subscription to our Mailchimp for Commerce7 app. We highly recommend turning it on, so Mailchimp sees what customers browse, not just what they buy.

= What about customers who aren't logged in? =

Their events are still sent. Mailchimp links their earlier browsing to their contact once they enter an email at checkout.

= Another plugin already adds Mailchimp's script. Is that a problem? =

No. This plugin skips loading it when it's already on the page. You can also turn off "Load Mailchimp's script on every page".

= I don't see any events. =

Logged-in administrators aren't tracked unless you turn on Debug mode or turn off "Don't track logged-in administrators". Debug mode logs every event and what was sent to Mailchimp in the browser console. If it says the Mailchimp pixel wasn't found, check that the code in the plugin's settings matches the one in the Mailchimp app in your Commerce7 admin, and that site tracking is turned on for your store in Mailchimp.

= Will it slow my site down? =

It's one small script with no dependencies. Mailchimp's own script loads asynchronously, and product lookups are cached in the browser session.

= My caching or optimization plugin delays scripts. =

The plugin's script is marked so Cloudflare Rocket Loader, WP Rocket, and similar tools leave it alone.

= Can developers change the configuration? =

Yes. The `vtcm_config` filter changes the settings passed to the browser script.

== Screenshots ==

1. Settings page: paste your Mailchimp site tracking code from Commerce7 and turn each event on or off.
2. Website activity on a Mailchimp contact's profile: the collections and wines they viewed, a wine added to their cart, and the checkout they started.
3. Added to cart and a product view on a Mailchimp contact's profile, with the SKU, quantity, price, and product IDs.
4. Debug mode on a collection page: the Viewed collection event and the collection name sent to Mailchimp, logged in the browser console.
5. Debug mode on a product page: the Viewed product event with the wine's IDs, SKU, price, image, URL, and categories.
6. Debug mode on add to cart: the Added to cart event with the wine added, its quantity and price, and the cart ID.
7. Debug mode on the cart page: the Viewed Cart event with every line item and the cart total.
8. Debug mode at checkout: the Started checkout event with the line items and total, for Mailchimp's Performs checkout action trigger.

== External services ==

This plugin connects to the following services.

**Mailchimp** (site tracking). On every front-end page it loads your Mailchimp site script from `chimpstatic.com` (unless turned off or already present) and sends the events above through it. Events include product details, cart items and, for logged-in Commerce7 customers and for guests who enter it at checkout, their email address. Data is sent only from visitors' browsers, and only when a site tracking code is set. [Mailchimp Terms of Use](https://mailchimp.com/legal/terms/), [Intuit Privacy Statement](https://www.intuit.com/privacy/statement/).

**Commerce7** (product details). When an event fires, the visitor's browser requests the product from Commerce7's public API (`api.commerce7.com`), sending your Commerce7 tenant ID and the product's SKU or URL slug. The tenant ID isn't private: Commerce7's own scripts already send it to the same API from your pages. This fills in the catalog ID, categories, and image. Results are cached for the browser session. On the first tracked event of a session it also requests your store's public settings from the same API, sending only the tenant ID, to read how your product and cart URLs are structured. [Commerce7 Terms of Service](https://www.commerce7.com/terms-of-service), [Commerce7 Privacy Policy](https://www.commerce7.com/privacy-policy).

== Changelog ==

= 1.0.0 =
* Initial release.
