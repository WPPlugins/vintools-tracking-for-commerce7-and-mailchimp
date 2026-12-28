<?php
/**
 * Removes all plugin data when the plugin is deleted (not on deactivation).
 */

if ( ! defined( 'WP_UNINSTALL_PLUGIN' ) ) {
	exit;
}

function vtcm_uninstall_site() {
	delete_option( 'vtcm_settings' );
	delete_option( 'vtcm_version' );
}

// Each site in a network keeps its own options.
if ( is_multisite() ) {
	foreach ( get_sites( array( 'fields' => 'ids', 'number' => 0 ) ) as $vtcm_site_id ) {
		switch_to_blog( $vtcm_site_id );
		vtcm_uninstall_site();
		restore_current_blog();
	}
} else {
	vtcm_uninstall_site();
}
