/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-43e44e5a'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "registerSW.js",
    "revision": "1872c500de691dce40960bb85481de07"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "0cca6ccd81dcbde161969ed5ab0d7fca"
  }, {
    "url": "pwa-512x512.png",
    "revision": "0cca6ccd81dcbde161969ed5ab0d7fca"
  }, {
    "url": "pwa-192x192.png",
    "revision": "d8d51cc792ebc3fc727114d70c92cd7a"
  }, {
    "url": "index.html",
    "revision": "9b18827d3a2172ddc4990a7e316f6772"
  }, {
    "url": "icon.svg",
    "revision": "7177e50001d12cae2685f85e6d560210"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "d8d51cc792ebc3fc727114d70c92cd7a"
  }, {
    "url": "assets/web-DgbZ9Bc8.js",
    "revision": null
  }, {
    "url": "assets/web-Dd-nOC9h.js",
    "revision": null
  }, {
    "url": "assets/src-D4EKdNhx.js",
    "revision": null
  }, {
    "url": "assets/index-INZdA7Br.css",
    "revision": null
  }, {
    "url": "assets/index-BcgI_WdJ.js",
    "revision": null
  }, {
    "url": "assets/aistudio/image_c6fe09b9.png",
    "revision": null
  }, {
    "url": "assets/aistudio/image_a2f276a7.png",
    "revision": null
  }, {
    "url": "assets/aistudio/image_5f6f448d.png",
    "revision": null
  }, {
    "url": "assets/aistudio/image_59154782.png",
    "revision": null
  }, {
    "url": "assets/aistudio/image_15e6c23b.png",
    "revision": null
  }, {
    "url": "assets/aistudio/image_08d49cb5.png",
    "revision": null
  }, {
    "url": "assets/aistudio/image_082d8971.png",
    "revision": null
  }, {
    "url": "assets/aistudio/Transfer_Slip_17ef0cbd.png",
    "revision": null
  }, {
    "url": "assets/aistudio/5555_4f7c7ab4.png",
    "revision": null
  }, {
    "url": "assets/aistudio/22_bc2110e2.png",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "d8d51cc792ebc3fc727114d70c92cd7a"
  }, {
    "url": "icon.svg",
    "revision": "7177e50001d12cae2685f85e6d560210"
  }, {
    "url": "pwa-192x192.png",
    "revision": "d8d51cc792ebc3fc727114d70c92cd7a"
  }, {
    "url": "pwa-512x512.png",
    "revision": "0cca6ccd81dcbde161969ed5ab0d7fca"
  }, {
    "url": "manifest.webmanifest",
    "revision": "d5537b8c98ec670ce02d8bee30465965"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html"), {
    denylist: [/^\/api\//, /\/version\.json$/]
  }));
  workbox.registerRoute(/\/version\.json(?:\?.*)?$/i, new workbox.NetworkOnly(), 'GET');
  workbox.registerRoute(/^\/api\/.*/i, new workbox.NetworkOnly(), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "gstatic-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
