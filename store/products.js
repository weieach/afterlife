/*
 * Store settings (store/index.html). Names, categories and cutouts come from the survey's
 * own files (survey/content/*.js, survey/content/images.js); this file adds what only the store needs.
 *
 * The selection itself isn't listed here: store.js ranks every item by how many published
 * wishlists picked it (the same responses the public gallery shows) and puts the top five
 * on sale, so it changes as people answer.
 */
window.STORE = {
  size: 5, // how many goods are on sale at once

  // Debugging: clicking the balance in the header sets it back to $0 and brings the promo back
  // 3s later, as on a first visit. Turn off (false) before the store goes public.
  debug: true,

  // Shown when the survey can't be reached: the top five as of Nov 24, 2026.
  fallback: ['apple-products', 'gold-bars', 'bmw-with-driver', 'fruit-desserts', 'garden-villa'],

  // Prices in US dollars, what the paper effigy would cost in a shop (placeholders: edit freely).
  // An item without its own price gets its category's.
  currency: 'USD',
  categoryPrices: {
    hobbies: 2.5,
    luxury: 4.8,
    tech: 2,
    care: 1.5,
    wealth: 1.2,
    food: 1.6,
    vices: 1.5,
    assistants: 3.5,
    misc: 2.4,
  },
  prices: {
    'apple-products': 2, // "an iPhone for $2" (the landing's second paragraph)
    'private-jet': 6, // "a private jet for a measly $6"
    'gold-bars': 1.2,
    'hell-money': 0.5,
    'atm': 3.2,
    'money-tree': 2.8,
    'gold-chest': 2.6,
    'ingot-mountain': 2.2,
    'villa-pool': 5.8,
    'garden-villa': 5.5,
    'mansion': 6.8,
    'courtyard-mansion': 6.6,
    'siheyuan': 5.9,
    'villa-3-storey': 5.2,
    'office-building': 7.5,
    'yacht': 6.5,
    'helicopter': 5.9,
    'bmw-with-driver': 4.2,
    'tesla-with-driver': 4.2,
    'mercedes-g': 4.5,
    'wuling-ev': 2.4,
    'hot-pot': 1.8,
    'id-documents': 0.8,
    'vegetable-garden': 3,
    'fruit-desserts': 1.4,
    'gas-station': 4.8,
  },

  // The photo behind the vending machine (a web copy of "vending bg.png", made with cwebp), and
  // where the machine in it stands, in the photo's own pixels: store/machine.js sizes the photo
  // so that machine is as wide as ours and stands on the same ground, centred behind it.
  backdrop: {
    show: false, // hidden for now: true puts the photo back (and sizes the machine to it)
    src: '../assets/vending bg (web).webp', // relative to store/
    width: 1000,
    height: 1328,
    machine: { left: 328, right: 670, bottom: 918 },
  },

  // The paper model every order downloads at checkout, whatever was bought (path relative to
  // store/; name: what the downloaded file is called)
  paperModel: {
    src: '../3th iteration - car low poly  (texture fix).pdf',
    name: 'underworld-paper-model.pdf',
  },

  // (Not used while paperModel is set.) Ready-made paper model PDFs, by item id (paths relative to store/). An item listed here
  // downloads its own file at checkout; any other gets a printable box with its cutout,
  // made in the browser (paper-model.js).
  // e.g. 'apple-products': 'models/apple-products.pdf',
  models: {},
};
