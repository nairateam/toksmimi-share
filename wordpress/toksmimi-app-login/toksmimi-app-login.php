<?php
/**
 * Plugin Name:       Toksmimi App Login
 * Description:       Lets the Toksmimi Products app sign in on hosting that removes the Authorization header. The app also sends its application password in an X-Toksmimi-Auth header; this hands it to WordPress, which checks it exactly like any application password.
 * Version:           1.0.0
 * Requires at least: 5.6
 * Requires PHP:      7.4
 * Author:            Oluwafemi Onabule
 * License:           GPL-2.0-or-later
 */

defined( 'ABSPATH' ) || exit;

/*
 * Some servers (this one included) drop the standard Authorization header before PHP sees
 * it, so WordPress never receives the app's login. Custom headers survive, so the app sends
 * the same "Basic <user:password>" value as X-Toksmimi-Auth too.
 *
 * This only fills in PHP_AUTH_USER / PHP_AUTH_PW when the server left them empty. WordPress
 * then validates them as an application password, which it only accepts for REST API and
 * XML-RPC requests, so this can't sign anyone in to the admin or the shop front.
 */
if ( empty( $_SERVER['PHP_AUTH_USER'] ) && ! empty( $_SERVER['HTTP_X_TOKSMIMI_AUTH'] ) ) {
	$toksmimi_header = trim( (string) $_SERVER['HTTP_X_TOKSMIMI_AUTH'] );
	if ( 0 === stripos( $toksmimi_header, 'basic ' ) ) {
		$toksmimi_login = base64_decode( substr( $toksmimi_header, 6 ), true );
		if ( false !== $toksmimi_login && false !== strpos( $toksmimi_login, ':' ) ) {
			list( $toksmimi_user, $toksmimi_password ) = explode( ':', $toksmimi_login, 2 );
			$_SERVER['PHP_AUTH_USER'] = $toksmimi_user;
			$_SERVER['PHP_AUTH_PW']   = $toksmimi_password;
		}
	}
	unset( $toksmimi_header, $toksmimi_login, $toksmimi_user, $toksmimi_password );
}
