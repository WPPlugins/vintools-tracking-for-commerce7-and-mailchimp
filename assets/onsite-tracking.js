/*!
 * Vintools Onsite Tracking for Commerce7 and Mailchimp
 * Watches window.dataLayer for GA4-style ecommerce events and forwards them to Mailchimp's site tracking pixel.
 */
( () => {
	'use strict';

	const config = window.VTCM_CONFIG;
	if ( ! config?.scriptUrl || window.__vtcmLoaded ) {
		return;
	}
	window.__vtcmLoaded = true;

	const log = ( ...args ) => {
		if ( config.debug ) {
			// eslint-disable-next-line no-console
			console.log( '[Onsite Tracking]', ...args );
		}
	};

	/* ---------- Mailchimp pixel ---------- */

	// The pixel is part of the store's MC.js script
	function loadMailchimp() {
		if (
			! config.loadMailchimp ||
			document.querySelector(
				'script#mcjs, script[src*="chimpstatic.com/mcjs-connected/"]'
			)
		) {
			return;
		}
		const script = document.createElement( 'script' );
		script.id = 'mcjs';
		script.async = true;
		script.setAttribute( 'data-cfasync', 'false' );
		script.src = config.scriptUrl;
		( document.head || document.documentElement ).appendChild( script );
	}

	// MC.js has no queue stub, so calls wait here until the pixel API exists and is installed
	const PIXEL_POLL = 250; // ms
	const PIXEL_TIMEOUT = 60000; // ms

	const pixel = new Promise( ( resolve ) => {
		const started = Date.now();
		const check = () => {
			const api = window.$mcSite?.pixel?.api;
			// The API object appears before the SDK is initialized, so wait for installed
			if ( api && window.$mcSite.pixel.installed ) {
				resolve( api );
			} else if ( Date.now() - started < PIXEL_TIMEOUT ) {
				window.setTimeout( check, PIXEL_POLL );
			} else {
				log( 'Mailchimp pixel not found, nothing sent' );
			}
		};
		check();
	} );

	// Retry a call the SDK rejects as not ready yet
	const CALL_RETRIES = 3;
	const CALL_RETRY_DELAY = 500; // ms

	async function callPixel( api, method, args ) {
		for ( let attempt = 0; ; attempt++ ) {
			try {
				return await api[ method ]( ...args );
			} catch ( error ) {
				if ( attempt >= CALL_RETRIES ) {
					throw error;
				}
				await new Promise( ( r ) => window.setTimeout( r, CALL_RETRY_DELAY ) );
			}
		}
	}

	// Calls run in the order they were made
	function mc( method, ...args ) {
		log( `→ mailchimp.${ method }`, ...args );
		pixel
			.then( ( api ) => callPixel( api, method, args ) )
			.catch( ( error ) => log( `mailchimp.${ method } failed`, error ) );
	}

	/* ---------- Helpers ---------- */

	const toNumber = ( value ) => parseFloat( value ) || 0;
	const roundPrice = ( amount ) => Math.round( amount * 100 ) / 100;

	function getCookie( name ) {
		const match = document.cookie.match(
			new RegExp( `(?:^|; )${ name }=([^;]*)` )
		);
		return match ? decodeURIComponent( match[ 1 ] ) : '';
	}

	const ogImageUrl = () =>
		document
			.querySelector( 'meta[property="og:image"]' )
			?.getAttribute( 'content' ) || '';

	/* ---------- Items ---------- */

	// C7 sends name, SKU, price, quantity (and image on view_item); the rest comes from the C7 product.
	// The IDs match the Vintools app's Mailchimp products, so they stay unset until the product is retrieved
	const formatItems = ( items = [] ) =>
		items.map( ( item ) => ( {
			id: undefined,
			productId: undefined,
			sku: item.item_id,
			title: item.item_name,
			quantity: toNumber( item.quantity ) || 1,
			price: toNumber( item.price ),
			imageUrl: item.item_image_url || '',
			currency: item.currency,
		} ) );

	const rowTotal = ( item ) => roundPrice( item.price * item.quantity );
	const itemsTotal = ( items ) =>
		roundPrice(
			items.reduce( ( sum, item ) => sum + rowTotal( item ), 0 )
		);

	/* ---------- Commerce7 products ---------- */

	// Retrieves the C7 product so events match the catalog's ID, categories, image and URL
	const C7_API_URL = 'https://api.commerce7.com/v1';
	const C7_TIMEOUT = 4000;
	const PRODUCT_CACHE_KEY = 'vtcm_product_';

	const products = {}; // SKU -> product, for this page
	const productRequests = {}; // SKU -> pending request

	const tenantId = () =>
		config.tenant ||
		document
			.getElementById( 'c7-javascript' )
			?.getAttribute( 'data-tenant' ) ||
		'';

	function getRequest( path ) {
		log( 'Fetching C7 API path:', path );
		return fetch( `${ C7_API_URL }/${ path }`, {
			headers: { tenant: tenantId() },
			signal: AbortSignal.timeout( C7_TIMEOUT ),
		} ).then( ( response ) => ( response.ok ? response.json() : null ) );
	}

	// item_id is the product id for products without variants
	const hasSku = ( product, sku ) =>
		!! product &&
		( product.id === sku ||
			( product.variants || [] ).some(
				( variant ) => variant.sku === sku
			) );

	function retrieveBySlug( slug ) {
		if ( ! slug ) {
			return Promise.resolve( null );
		}
		return getRequest( `product-for-web/${ encodeURIComponent( slug ) }` );
	}

	// Router type and base routes from Commerce7's settings, loaded before the first event is handled
	const ROUTES_CACHE_KEY = 'vtcm_routes_';
	const path = ( value, fallback ) => {
		const route = String( value || '' ).replace( /^\/+|\/+$/g, '' );
		return route ? `/${ route }` : fallback;
	};

	// config.routes overrides Commerce7's settings
	const overrides = config.routes || {};
	const withOverrides = ( base ) => ( {
		...base,
		hash: overrides.router ? overrides.router === 'hash' : base.hash,
		product: path( overrides.product, base.product ),
	} );

	let routes = withOverrides( {
		hash: false,
		product: path( config.productPath, '/product' ),
		cart: '/cart',
	} );
	let routesRequest = null;

	function loadRoutes() {
		const tenant = tenantId();
		if ( routesRequest || ! tenant ) {
			return routesRequest;
		}
		const apply = ( settings ) => {
			routes = withOverrides( {
				hash: settings.routerType === 'Hash',
				product: path( settings.baseRoute?.product, routes.product ),
				cart: path( settings.baseRoute?.cart, routes.cart ),
			} );
			log( 'C7 routes:', routes );
		};
		try {
			const cached = window.sessionStorage.getItem(
				ROUTES_CACHE_KEY + tenant
			);
			if ( cached ) {
				apply( JSON.parse( cached ) );
				return ( routesRequest = Promise.resolve() );
			}
		} catch {}

		routesRequest = getRequest( 'setting/for-web' )
			.then( ( settings ) => {
				if ( ! settings?.routerType ) {
					throw new Error( 'no routerType' );
				}
				apply( settings );
				try {
					const { routerType, baseRoute } = settings;
					window.sessionStorage.setItem(
						ROUTES_CACHE_KEY + tenant,
						JSON.stringify( { routerType, baseRoute } )
					);
				} catch {}
			} )
			.catch( ( error ) => {
				log( 'C7 settings request failed, using default routes:', error );
			} );
		return routesRequest;
	}

	// The slug is the last segment of the path, or of the hash on hash-routed stores
	function slugFrom( { pathname, hash } ) {
		const route = routes.hash ? hash.slice( 1 ).split( '?' )[ 0 ] : pathname;
		const segment = route.split( '/' ).filter( Boolean ).pop();
		return segment ? decodeURIComponent( segment ) : '';
	}

	const productUrl = ( slug ) =>
		`${ window.location.origin }${ routes.product }${
			routes.hash ? '#' : ''
		}/${ slug }`;

	const presence = ( value ) => String( value ?? '' ).trim() || undefined;

	const capitalize = ( text ) =>
		text.charAt( 0 ).toUpperCase() + text.slice( 1 ).toLowerCase();

	const unique = ( values ) => [
		...new Set( values.map( presence ).filter( Boolean ) ),
	];

	// Product type, wine type, varietal and collections
	const productCategories = ( product ) =>
		unique( [
			product.type && capitalize( product.type ),
			product.wine?.type,
			product.wine?.varietal,
			...( product.collections || [] ).map(
				( collection ) => collection.title
			),
		] );

	// Only what events use, to keep sessionStorage small
	const toCachedProduct = ( product ) => ( {
		id: product.id,
		title: product.title,
		slug: product.slug,
		image: product.image,
		categories: productCategories( product ),
		variants: ( product.variants || [] ).map(
			( { id, sku, addToCartPrice } ) => ( {
				id,
				sku,
				price: addToCartPrice / 100 || undefined,
			} )
		),
	} );

	function getCachedProduct( sku ) {
		if ( ! products[ sku ] ) {
			try {
				const json = window.sessionStorage.getItem(
					PRODUCT_CACHE_KEY + sku
				);
				if ( json ) {
					products[ sku ] = JSON.parse( json );
				}
			} catch {}
		}
		return hasSku( products[ sku ], sku ) ? products[ sku ] : null;
	}

	function cacheProduct( product ) {
		const json = JSON.stringify( product );
		for ( const key of [
			product.id,
			...product.variants.map( ( variant ) => variant.sku ),
		].filter( Boolean ) ) {
			products[ key ] = product;
			try {
				window.sessionStorage.setItem( PRODUCT_CACHE_KEY + key, json );
			} catch {}
		}
	}

	// v1 has no SKU search and omits unavailable variants, so SKUs are also read from the
	// product and cart responses the storefront requests. Read only: v2 is internal
	const PRODUCTS_URL =
		/^https:\/\/api\.commerce7\.com\/v2\/product\/(slug\/[^/?#]+\/for-web|for-web)\/?(\?|$)/;
	const CART_URL =
		/^https:\/\/api\.commerce7\.com\/v2\/cart\/[^/?#]+(\/item)?\/?$/;

	const cartLines = {}; // SKU -> line from a C7 cart response
	const waiting = new Set(); // lookups waiting for a C7 response

	const wakeLookups = () => [ ...waiting ].forEach( ( check ) => check() );

	function readProducts( response ) {
		for ( const product of response?.products || [ response ] ) {
			if (
				product?.id &&
				product.slug &&
				Array.isArray( product.variants )
			) {
				cacheProduct( toCachedProduct( product ) );
			}
		}
		wakeLookups();
	}

	function readCart( cart ) {
		if ( ! Array.isArray( cart?.items ) ) {
			return;
		}
		for ( const line of cart.items ) {
			if ( line.sku && line.productId && line.productVariantId ) {
				cartLines[ line.sku ] = line;
			}
		}
		wakeLookups();
	}

	// A cart line has the IDs. Categories and the rest come from its slug, when v1 has the product
	async function fromCartLine( sku, line ) {
		const found = await retrieveBySlug( line.productSlug ).catch(
			() => null
		);
		const variant = { id: line.productVariantId, sku };

		if ( found?.id === line.productId ) {
			const product = toCachedProduct( found );
			product.variants = [
				...product.variants.filter( ( v ) => v.sku !== sku ),
				variant,
			];
			cacheProduct( product );
			return product;
		}
		return {
			id: line.productId,
			title: line.productTitle,
			slug: line.productSlug,
			image: line.image,
			categories: [],
			variants: [ variant ],
		};
	}

	// Resolves once the SKU is known: from the cache, the v1 slug, or a C7 response however
	// late it arrives. Without a timeout it waits for the life of the page
	function findProduct( sku, slug, timeout ) {
		return new Promise( ( resolve ) => {
			let timer;
			let usingLine = false;
			const finish = ( product ) => {
				waiting.delete( check );
				window.clearTimeout( timer );
				resolve( product );
			};
			const check = () => {
				const cached = getCachedProduct( sku );
				if ( cached ) {
					finish( cached );
				} else if ( cartLines[ sku ] && ! usingLine ) {
					usingLine = true;
					waiting.delete( check );
					window.clearTimeout( timer );
					fromCartLine( sku, cartLines[ sku ] ).then( resolve );
				}
			};

			waiting.add( check );
			if ( timeout ) {
				timer = window.setTimeout( () => finish( null ), timeout );
			}
			check();

			if ( slug && waiting.has( check ) ) {
				retrieveBySlug( slug )
					.then( ( found ) => {
						if ( hasSku( found, sku ) ) {
							cacheProduct( toCachedProduct( found ) );
							check();
						}
					} )
					.catch( ( error ) =>
						log( 'C7 product request failed:', sku, error )
					);
			}
		} );
	}

	// Resolves to null on timeout; the event then uses the dataLayer data
	function retrieveProduct( sku, slug, timeout ) {
		if ( ! sku || ! tenantId() ) {
			return Promise.resolve( null );
		}

		const key = `${ sku }|${ timeout || '' }`;
		productRequests[ key ] ??= findProduct( sku, slug, timeout )
			.then( ( product ) => {
				log( product ? 'C7 product:' : 'C7 product not found:', sku );
				return product;
			} )
			.finally( () => delete productRequests[ key ] );

		return productRequests[ key ];
	}

	// Keeps the dataLayer price and quantity (may include club or promo discounts)
	function withProduct( item, product ) {
		if ( ! product ) {
			return item;
		}

		// Never another variant's ID; only an item_id that is the product id takes the first
		const variant =
			product.variants.find( ( { sku } ) => sku === item.sku ) ||
			( product.id === item.sku && product.variants[ 0 ] ) ||
			{};

		return {
			...item,
			id: variant.id,
			productId: product.id,
			title: product.title || item.title,
			productUrl: product.slug ? productUrl( product.slug ) : product.url,
			imageUrl: product.image || item.imageUrl,
			categories: product.categories,
		};
	}

	// C7's view_item reports the first variant, so the viewed one is read from the product's options
	const FORM_POLL = 100; // ms
	const FORM_TIMEOUT = 3000; // ms

	function selectedSku( product ) {
		return new Promise( ( resolve ) => {
			const started = Date.now();
			const check = () => {
				const form = document
					.getElementById( `c7-quantity-${ product.id }` )
					?.closest( 'form' );
				const sku = form?.elements.namedItem( 'sku' )?.value;
				if ( sku || Date.now() - started >= FORM_TIMEOUT ) {
					resolve( sku );
				} else {
					window.setTimeout( check, FORM_POLL );
				}
			};
			check();
		} );
	}

	async function viewedItem( item, product, slug ) {
		if (
			! product ||
			product.variants.length < 2 ||
			( product.slug ? product.slug !== slug : product.url !== productUrl( slug ) )
		) {
			return item;
		}
		const sku = await selectedSku( product );
		const variant = product.variants.find( ( v ) => v.sku === sku );
		if ( ! variant || sku === item.sku ) {
			return item;
		}
		log( 'selected variant:', sku, 'C7 sent:', item.sku );
		return { ...item, sku, price: variant.price };
	}

	// How long an event is held for its products. Single-product events can't be sent
	// without IDs, so they have no limit
	const LINES_WAIT = 10000; // ms
	const productWait = ( event ) =>
		[ 'view_item', 'add_to_cart' ].includes( event ) ? 0 : LINES_WAIT;

	const enrichItems = ( items, slug, timeout ) =>
		Promise.all(
			items.map( ( item ) =>
				retrieveProduct( item.sku, slug, timeout ).then(
					async ( product ) =>
						withProduct(
							slug
								? await viewedItem( item, product, slug )
								: item,
							product
						)
				)
			)
		);

	/* ---------- Identify ---------- */

	function decodeJwt( token ) {
		try {
			const payload = token
				.split( '.' )[ 1 ]
				.replace( /-/g, '+' )
				.replace( /_/g, '/' );
			const bytes = Uint8Array.from( window.atob( payload ), ( char ) =>
				char.charCodeAt( 0 )
			);
			return JSON.parse( new TextDecoder().decode( bytes ) );
		} catch {
			return null;
		}
	}

	let identifiedToken = '';

	function identify() {
		const token = getCookie( 'customerToken' );
		if ( ! token || token === identifiedToken ) {
			return;
		}

		const claims = decodeJwt( token );
		log( 'customerToken claims', claims );
		if ( ! claims?.email ) {
			return;
		}

		identifiedToken = token;
		identifyEmail( claims.email );
	}

	const identifyEmail = ( email ) =>
		mc( 'identify', { type: 'EMAIL', value: email } );

	/* ---------- Store currency ---------- */

	// Read from the settings request C7 makes on every page
	const SETTINGS_URL =
		/^https:\/\/api\.commerce7\.com\/v2\/setting\/for-web(?:[?#]|$)/;
	let storeCurrency;

	function readStoreCurrency() {
		try {
			const settings =
				this.responseType === 'json'
					? this.response
					: JSON.parse( this.responseText );
			storeCurrency = presence( settings?.currency ) || storeCurrency;
		} catch {}
	}

	// Some events have the currency on the event, some on the items, and view_cart on neither
	const eventCurrency = ( ecommerce, items ) =>
		ecommerce.currency ||
		items.find( ( item ) => item.currency )?.currency ||
		storeCurrency;

	/* ---------- Guest identify ---------- */

	// A guest's email is only in checkout's PUT /v2/cart/<cartId>, so watch it and identify once C7 accepts it.
	// isSubscribe is ignored: identifying never grants marketing consent
	const CART_UPDATE_URL =
		/^https:\/\/api\.commerce7\.com\/v2\/cart\/[^/?#]+\/?$/;
	let identifiedGuestEmail = '';

	function identifyGuest( email ) {
		email = String( email || '' )
			.trim()
			.toLowerCase();

		// Logged-in customers are identified from their token
		if (
			! email ||
			email === identifiedGuestEmail ||
			getCookie( 'customerToken' )
		) {
			return;
		}

		identifiedGuestEmail = email;
		identifyEmail( email );
	}

	function watchCommerce7Requests() {
		const { open, send } = window.XMLHttpRequest.prototype;

		window.XMLHttpRequest.prototype.open = function (
			method,
			url,
			...rest
		) {
			this.__vtcm = {
				method: String( method ).toUpperCase(),
				url: String( url ),
			};
			return open.call( this, method, url, ...rest );
		};

		window.XMLHttpRequest.prototype.send = function ( body ) {
			const request = this.__vtcm;

			if (
				request?.method === 'GET' &&
				SETTINGS_URL.test( request.url )
			) {
				this.addEventListener( 'load', readStoreCurrency );
			}

			const read =
				( request?.method === 'GET' &&
					PRODUCTS_URL.test( request.url ) &&
					readProducts ) ||
				( [ 'GET', 'POST', 'PUT' ].includes( request?.method ) &&
					CART_URL.test( request.url ) &&
					readCart );
			if ( read ) {
				this.addEventListener( 'load', () => {
					if ( this.status < 200 || this.status >= 300 ) {
						return;
					}
					try {
						read(
							this.responseType === 'json'
								? this.response
								: JSON.parse( this.responseText )
						);
					} catch {}
				} );
			}

			if (
				request?.method === 'PUT' &&
				CART_UPDATE_URL.test( request.url ) &&
				typeof body === 'string'
			) {
				this.addEventListener( 'load', () => {
					if ( this.status < 200 || this.status >= 300 ) {
						return;
					}
					try {
						const { email } = JSON.parse( body );
						log(
							'C7 cart email saved',
							request.url,
							email,
							firedAt()
						);
						identifyGuest( email );
					} catch {}
				} );
			}

			return send.call( this, body );
		};
	}

	/* ---------- Events ---------- */

	// Drops unset and empty values
	const compact = ( object ) =>
		Object.fromEntries(
			Object.entries( object ).filter(
				( [ , value ] ) =>
					value !== undefined &&
					value !== '' &&
					! ( Array.isArray( value ) && ! value.length )
			)
		);

	// Mailchimp's product object, or null without the IDs it requires
	function toProduct( item, currency ) {
		if ( ! item.id || ! item.productId ) {
			log( 'no IDs - C7 product not retrieved:', item.sku );
			return null;
		}

		return compact( {
			id: item.id,
			productId: item.productId,
			title: item.title,
			price: item.price,
			currency,
			sku: item.sku,
			imageUrl: item.imageUrl || ogImageUrl(),
			productUrl: item.productUrl,
			categories: item.categories,
		} );
	}

	const handlers = {
		view_item( ecommerce, [ item ] ) {
			const product = toProduct(
				{
					...item,
					productUrl: item.productUrl || window.location.href,
				},
				ecommerce.currency
			);
			if ( product ) {
				mc( 'track', 'PRODUCT_VIEWED', { product } );
			}
		},

		add_to_cart( ecommerce, [ item ] ) {
			const product = toProduct( item, ecommerce.currency );
			if ( ! product ) {
				return;
			}
			mc(
				'track',
				'PRODUCT_ADDED_TO_CART',
				compact( {
					cartId: getCookie( 'cartId' ),
					product: compact( {
						item: product,
						quantity: item.quantity,
						price: rowTotal( item ),
						currency: ecommerce.currency,
					} ),
				} )
			);
		},

		view_cart( ecommerce, items ) {
			const cartId = getCookie( 'cartId' );
			if ( ! cartId ) {
				log( 'no cartId cookie, cart view not sent' );
				return;
			}

			const lineItems = items.flatMap( ( item ) => {
				const product = toProduct( item, ecommerce.currency );
				return product
					? [
							compact( {
								item: product,
								quantity: item.quantity,
								price: rowTotal( item ),
							} ),
						]
					: [];
			} );

			mc( 'track', 'CART_VIEWED', {
				cart: compact( {
					id: cartId,
					lineItems,
					totalPrice: ecommerce.value
						? toNumber( ecommerce.value )
						: itemsTotal( items ),
					currency: ecommerce.currency,
				} ),
			} );
		},

		// Only needs the collection's name, so it gets the dataLayer items as is
		view_item_list( ecommerce, items ) {
			const categoryName = presence(
				ecommerce.item_list_name ?? items[ 0 ]?.item_list_name
			);
			if ( ! categoryName ) {
				log( 'no item_list_name, category view not sent' );
				return;
			}
			mc( 'track', 'PRODUCT_CATEGORY_VIEWED', { categoryName } );
		},

		begin_checkout( ecommerce, items ) {
			// C7 reuses the cart ID as the order ID, so it names the checkout too
			const cartId = getCookie( 'cartId' );
			if ( ! cartId ) {
				log( 'no cartId cookie, checkout not sent' );
				return;
			}

			const lineItems = items.flatMap( ( item ) => {
				const product = toProduct( item, ecommerce.currency );
				return product
					? [ { item: product, quantity: item.quantity } ]
					: [];
			} );

			mc( 'track', 'CHECKOUT_STARTED', {
				checkout: compact( {
					id: cartId,
					cartId,
					lineItems,
					totalPrice: ecommerce.value
						? toNumber( ecommerce.value )
						: itemsTotal( items ),
					currency: ecommerce.currency,
				} ),
			} );
		},
	};

	/* ---------- dataLayer listener ---------- */

	const DUPLICATE_WINDOW = 1500; // ms
	const recentEvents = {}; // signature -> time it was last handled

	// To match C7 cart webhooks' updatedAt when debugging
	const firedAt = () =>
		`${ new Date().toISOString() } cartId=${ getCookie( 'cartId' ) }`;

	function parseEntry( entry ) {
		if ( ! entry || typeof entry !== 'object' ) {
			return null;
		}

		// gtag() style: ['event', 'add_to_cart', {...}] (array or arguments object)
		if (
			typeof entry.length === 'number' &&
			entry[ 0 ] === 'event' &&
			typeof entry[ 1 ] === 'string'
		) {
			const params = entry[ 2 ] || {};
			return { name: entry[ 1 ], ecommerce: params.ecommerce || params };
		}
		// GTM style: { event: 'add_to_cart', ecommerce: {...} }
		if ( typeof entry.event === 'string' ) {
			return { name: entry.event, ecommerce: entry.ecommerce || entry };
		}
		return null;
	}

	function isDuplicate( event ) {
		let signature;
		try {
			signature = event.name + JSON.stringify( event.ecommerce.items );
		} catch {
			signature = event.name;
		}

		const now = Date.now();
		const duplicate =
			now - ( recentEvents[ signature ] || 0 ) < DUPLICATE_WINDOW;
		recentEvents[ signature ] = now;
		return duplicate;
	}

	function handleDataLayerEntry( entry ) {
		let event;
		try {
			event = parseEntry( entry );
		} catch {
			return;
		}
		if ( ! event || ! handlers[ event.name ] ) {
			return;
		}

		if ( ! config.events?.[ event.name ] ) {
			log( 'event disabled in settings:', event.name );
			return;
		}
		if ( ! event.ecommerce?.items ) {
			log( 'no items on', event.name, event.ecommerce );
			return;
		}
		if ( isDuplicate( event ) ) {
			log( 'duplicate ignored', event.name );
			return;
		}

		log( 'captured', event.name, firedAt(), event.ecommerce );
		identify();

		if ( event.name === 'view_item_list' ) {
			handlers.view_item_list( event.ecommerce, event.ecommerce.items );
			return;
		}

		const items = formatItems( event.ecommerce.items );
		if ( ! items.length ) {
			return;
		}

		const { pathname, hash } = window.location;
		Promise.resolve( loadRoutes() )
			.then( () =>
				enrichItems(
					items,
					event.name === 'view_item' ? slugFrom( { pathname, hash } ) : '',
					productWait( event.name )
				)
			)
			.then( ( enrichedItems ) =>
				handlers[ event.name ](
					{
						...event.ecommerce,
						currency: eventCurrency( event.ecommerce, items ),
					},
					enrichedItems
				)
			)
			.catch( ( error ) => log( 'handler error', error ) );
	}

	function dataLayerListener() {
		const dataLayer = ( window.dataLayer = window.dataLayer || [] );
		if ( dataLayer.__vtcm ) {
			return;
		}
		dataLayer.__vtcm = true;

		// Replay anything pushed before we loaded
		Array.from( dataLayer ).forEach( handleDataLayerEntry );

		const push = dataLayer.push;
		dataLayer.push = ( ...entries ) => {
			const result = push.apply( dataLayer, entries );
			entries.forEach( handleDataLayerEntry );
			return result;
		};
	}

	// Wait for the whole page, so a snippet lower down isn't loaded twice
	if ( document.readyState === 'loading' ) {
		document.addEventListener( 'DOMContentLoaded', loadMailchimp );
	} else {
		loadMailchimp();
	}
	identify();
	watchCommerce7Requests();
	dataLayerListener();
	if ( ! window.isSecureContext ) {
		log( "Mailchimp's pixel needs HTTPS, no events will be sent" );
	}
	log( 'ready', config );
} )();
