<?php
/**
 * Plugin Name: Vintools Onsite Tracking for Commerce7 and Mailchimp
 * Description: Sends product and collection views, cart activity, and checkouts from your Commerce7 store to Mailchimp's site tracking pixel.
 * Version:     1.0.0
 * Requires at least: 6.6
 * Author: Vintools
 * Author URI: https://vintools.co
 * Requires PHP: 7.4
 * License:     GPLv3
 * License URI: https://www.gnu.org/licenses/gpl-3.0.html
 * Text Domain: vintools-tracking-for-commerce7-and-mailchimp
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'VTCM_VERSION', '1.0.0' );

class VTCM_Plugin {
	const SETTINGS_OPTION = 'vtcm_settings';
	const VERSION_OPTION  = 'vtcm_version';
	const PAGE_SLUG       = 'vintools-tracking-for-commerce7-and-mailchimp';
	// Accepts the script URL on its own or inside the pasted snippet.
	const SCRIPT_URL      = '#https://chimpstatic\.com/[A-Za-z0-9_\-./]+\.js#';

	public static $page_hook = '';

	public static function init() {
		add_action( 'admin_menu', array( __CLASS__, 'add_settings_page' ) );
		// On 'init' (not admin_init) so the REST API can see the setting too.
		add_action( 'init', array( __CLASS__, 'register_setting' ) );
		add_action( 'init', array( __CLASS__, 'upgrade' ), 5 );
		add_action( 'admin_enqueue_scripts', array( __CLASS__, 'enqueue_admin' ) );
		add_action( 'wp_enqueue_scripts', array( __CLASS__, 'enqueue_frontend' ), 1 );
		add_filter( 'script_loader_tag', array( __CLASS__, 'add_script_tag_attributes' ), 10, 2 );
		add_filter( 'plugin_action_links_' . plugin_basename( __FILE__ ), array( __CLASS__, 'add_action_links' ) );
		add_filter( 'site_status_tests', array( __CLASS__, 'add_site_status_tests' ) );
	}

	// One migration per release that changes stored data, keyed by the version that introduced it,
	// e.g. '1.1.0' => array( __CLASS__, 'upgrade_1_1_0' ). Each runs once, oldest first.
	private static function get_upgrades() {
		return array();
	}

	private static function is_upgrade_required() {
		return version_compare( get_option( self::VERSION_OPTION, '0' ), VTCM_VERSION, '<' );
	}

	// Priority 5 so it runs before register_setting().
	public static function upgrade() {
		if ( ! self::is_upgrade_required() ) {
			return;
		}
		$from = get_option( self::VERSION_OPTION, '0' );
		foreach ( self::get_upgrades() as $version => $upgrade ) {
			if ( version_compare( $from, $version, '<' ) ) {
				call_user_func( $upgrade );
			}
		}
		self::prune_settings();
		update_option( self::VERSION_OPTION, VTCM_VERSION );
	}

	// The REST schema uses additionalProperties: false, so one leftover key (e.g. a removed setting)
	// makes WP return the whole setting as null and the React settings page never loads.
	private static function prune_settings() {
		$settings = get_option( self::SETTINGS_OPTION );
		if ( ! is_array( $settings ) ) {
			return;
		}
		$known = array_intersect_key( $settings, self::get_defaults() );
		if ( $known !== $settings ) {
			update_option( self::SETTINGS_OPTION, $known );
		}
	}

	// Integer defaults are on/off toggles; the REST schema and sanitize_settings() are built from this list.
	public static function get_defaults() {
		return array(
			'vtcm_site_script'    => '',
			'vtcm_load_mailchimp' => 1,
			'vtcm_view_item'      => 1,
			'vtcm_add_to_cart'    => 1,
			'vtcm_view_cart'      => 1,
			'vtcm_view_item_list' => 1,
			'vtcm_begin_checkout' => 1,
			'vtcm_exclude_admins' => 1,
			'vtcm_debug'          => 0,
		);
	}

	private static function is_toggle( $default ) {
		return is_int( $default );
	}

	public static function get_settings() {
		return wp_parse_args( get_option( self::SETTINGS_OPTION, array() ), self::get_defaults() );
	}

	public static function register_setting() {
		$properties = array();
		foreach ( self::get_defaults() as $key => $default ) {
			$properties[ $key ] = array( 'type' => self::is_toggle( $default ) ? 'boolean' : 'string' );
		}

		register_setting( 'vtcm', self::SETTINGS_OPTION, array(
			'type'              => 'object',
			'default'           => self::get_defaults(),
			'sanitize_callback' => array( __CLASS__, 'sanitize_settings' ),
			'show_in_rest'      => array(
				'schema' => array(
					'type'                 => 'object',
					'additionalProperties' => false,
					'properties'           => $properties,
				),
			),
		) );
	}

	public static function sanitize_settings( $input ) {
		$defaults = self::get_defaults();
		$settings = array();
		$input    = is_array( $input ) ? $input : array();

		foreach ( $defaults as $key => $default ) {
			// A missing key keeps its default, so upgrades and new settings don't switch anything off.
			if ( self::is_toggle( $default ) ) {
				$settings[ $key ] = ! isset( $input[ $key ] ) ? $default : ( empty( $input[ $key ] ) ? 0 : 1 );
			}
		}

		$site_script                  = isset( $input['vtcm_site_script'] ) && is_string( $input['vtcm_site_script'] ) ? $input['vtcm_site_script'] : '';
		$settings['vtcm_site_script'] = preg_match( self::SCRIPT_URL, $site_script, $match ) ? $match[0] : '';

		return $settings;
	}

	public static function enqueue_frontend() {
		$settings = self::get_settings();
		if ( '' === $settings['vtcm_site_script'] ) {
			return;
		}
		if ( $settings['vtcm_exclude_admins'] && current_user_can( 'manage_options' ) && ! $settings['vtcm_debug'] ) {
			return;
		}

		// Tenant and product route come from the Commerce7 for WordPress plugin.
		$c7        = get_option( 'c7wp_settings', array() );
		$c7        = is_array( $c7 ) ? $c7 : array();
		$c7_routes = isset( $c7['c7wp_frontend_routes'] ) && is_array( $c7['c7wp_frontend_routes'] ) ? $c7['c7wp_frontend_routes'] : array();

		$config = apply_filters( 'vtcm_config', array(
			'scriptUrl'     => $settings['vtcm_site_script'],
			'tenant'        => isset( $c7['c7wp_tenant'] ) ? (string) $c7['c7wp_tenant'] : '',
			'productPath'   => ! empty( $c7_routes['product'] ) ? trim( (string) $c7_routes['product'], '/' ) : 'product',
			'loadMailchimp' => (bool) $settings['vtcm_load_mailchimp'],
			'debug'         => (bool) $settings['vtcm_debug'],
			'events'        => array(
				'view_item'      => (bool) $settings['vtcm_view_item'],
				'add_to_cart'    => (bool) $settings['vtcm_add_to_cart'],
				'view_cart'      => (bool) $settings['vtcm_view_cart'],
				'view_item_list' => (bool) $settings['vtcm_view_item_list'],
				'begin_checkout' => (bool) $settings['vtcm_begin_checkout'],
			),
		) );

		// Load in <head> so we can wrap dataLayer.push before Commerce7 fires anything.
		wp_register_script( 'vtcm', plugins_url( self::tracker_path(), __FILE__ ), array(), VTCM_VERSION, false );
		wp_add_inline_script( 'vtcm', 'window.VTCM_CONFIG = ' . wp_json_encode( $config, JSON_HEX_TAG ) . ';', 'before' );
		wp_enqueue_script( 'vtcm' );
	}

	// The minified build, or the source with SCRIPT_DEBUG or before a build.
	private static function tracker_path() {
		$min   = 'build/onsite-tracking.js';
		$debug = defined( 'SCRIPT_DEBUG' ) && SCRIPT_DEBUG;
		return ! $debug && is_readable( plugin_dir_path( __FILE__ ) . $min ) ? $min : 'assets/onsite-tracking.js';
	}

	// Stop Cloudflare Rocket Loader / WP Rocket / etc. from delaying or rewriting our script.
	public static function add_script_tag_attributes( $tag, $handle ) {
		if ( 'vtcm' === $handle ) {
			$tag = str_replace( '<script ', '<script data-cfasync="false" data-no-optimize="1" data-no-defer="1" data-no-minify="1" nowprocket ', $tag );
		}
		return $tag;
	}

	public static function add_action_links( $links ) {
		array_unshift(
			$links,
			sprintf(
				'<a href="%s">%s</a>',
				esc_url( admin_url( 'options-general.php?page=' . self::PAGE_SLUG ) ),
				esc_html__( 'Settings', 'vintools-tracking-for-commerce7-and-mailchimp' )
			)
		);
		return $links;
	}

	public static function add_settings_page() {
		$title           = __( 'Mailchimp Onsite Tracking', 'vintools-tracking-for-commerce7-and-mailchimp' );
		self::$page_hook = add_options_page( $title, $title, 'manage_options', self::PAGE_SLUG, array( __CLASS__, 'render_settings_page' ) );
	}

	// The settings screen is a compiled React app; a copy without build/ explains itself instead of fataling.
	private static function has_build() {
		return is_readable( plugin_dir_path( __FILE__ ) . 'build/index.asset.php' ) && is_readable( plugin_dir_path( __FILE__ ) . 'build/index.js' );
	}

	public static function render_settings_page() {
		if ( ! self::has_build() ) {
			printf(
				'<div class="wrap"><div class="notice notice-error"><p>%s</p></div></div>',
				esc_html__( 'The settings screen files are missing. Reinstall the plugin from WordPress.org.', 'vintools-tracking-for-commerce7-and-mailchimp' )
			);
			return;
		}
		echo '<div class="wrap"><div id="vtcm-root"></div></div>';
	}

	public static function add_site_status_tests( $tests ) {
		$tests['direct']['vtcm_site_script'] = array(
			'label' => __( 'Mailchimp site tracking code is set', 'vintools-tracking-for-commerce7-and-mailchimp' ),
			'test'  => array( __CLASS__, 'test_site_script' ),
		);
		return $tests;
	}

	public static function test_site_script() {
		$result = array(
			'label'       => __( 'Mailchimp onsite tracking is set up', 'vintools-tracking-for-commerce7-and-mailchimp' ),
			'status'      => 'good',
			'badge'       => array(
				'label' => __( 'Mailchimp Onsite Tracking', 'vintools-tracking-for-commerce7-and-mailchimp' ),
				'color' => 'blue',
			),
			'description' => sprintf(
				'<p>%s</p>',
				esc_html__( 'A Mailchimp site tracking code is set, so Commerce7 product and collection views, cart activity, and checkouts are sent to Mailchimp.', 'vintools-tracking-for-commerce7-and-mailchimp' )
			),
			'actions'     => '',
			'test'        => 'vtcm_site_script',
		);

		if ( '' === self::get_settings()['vtcm_site_script'] ) {
			$result['status']      = 'recommended';
			$result['label']       = __( 'Mailchimp onsite tracking needs your site tracking code', 'vintools-tracking-for-commerce7-and-mailchimp' );
			$result['description'] = sprintf(
				'<p>%s</p>',
				esc_html__( 'No events are sent to Mailchimp until you paste your Mailchimp site tracking code.', 'vintools-tracking-for-commerce7-and-mailchimp' )
			);
			$result['actions']     = sprintf(
				'<p><a href="%s">%s</a></p>',
				esc_url( admin_url( 'options-general.php?page=' . self::PAGE_SLUG ) ),
				esc_html__( 'Add your site tracking code', 'vintools-tracking-for-commerce7-and-mailchimp' )
			);
		}

		return $result;
	}

	public static function enqueue_admin( $hook ) {
		if ( $hook !== self::$page_hook ) {
			return;
		}
		$dir = plugin_dir_path( __FILE__ );
		if ( ! self::has_build() ) {
			return;
		}
		$asset = include $dir . 'build/index.asset.php';

		wp_enqueue_script( 'vtcm-admin', plugins_url( 'build/index.js', __FILE__ ), $asset['dependencies'], $asset['version'], true );
		wp_set_script_translations( 'vtcm-admin', 'vintools-tracking-for-commerce7-and-mailchimp' );
		wp_enqueue_style( 'wp-components' );
		if ( file_exists( $dir . 'build/style-index.css' ) ) {
			wp_enqueue_style( 'vtcm-admin', plugins_url( 'build/style-index.css', __FILE__ ), array( 'wp-components' ), $asset['version'] );
		}
	}
}

VTCM_Plugin::init();
