/* Chifbay booking — the selling copy, the photos and the route map data.
 *
 * Why this file exists, and what must NOT go in it:
 *
 *   The Worker's catalog.js is the ONLY place that decides money, duration and
 *   departure times. This file never repeats a price or a time. It holds the
 *   things a price list should not hold: which photo to show, which stops the
 *   boat passes, and the words that make someone want to go.
 *
 *   So: change a price -> catalog.js. Change a photo or a sentence -> here.
 *
 * Keys are "<tripId>/<variantId>", exactly as they come from /v1/catalogue.
 * An unknown key simply renders without a photo or a map. It never breaks.
 */
window.CHIFBAY_CONTENT = (function () {
  "use strict";

  /* Every place the boat passes, west of Funchal, in order.
     `km` is the real distance from Marina do Funchal by sea. The map is drawn
     from these numbers, so the spacing on screen matches the real coast. */
  // `icon` keys into ICON_PATHS in booking.js — the same gold line-icon set
  // already used on the tour pages' itinerary timeline (peak.css, data-ic).
  // Câmara de Lobos is a working fishing harbour (fisher), Cabo Girão is the
  // sheer 580 m cliff face (cliff — the drone is what FLIES there, the cliff
  // is what makes the place; the itinerary timeline uses "drone" for the
  // same spot, so this map reads as the cliff you see on the way TO the
  // drone shot rather than repeating the same glyph).
  var STOPS = [
    { id: "funchal",  name: "Funchal",           km: 0,    icon: "anchor" },
    { id: "camara",   name: "Câmara de Lobos",   km: 6,    icon: "fisher" },
    { id: "girao",    name: "Cabo Girão",        km: 9,    icon: "cliff" },
    { id: "faja",     name: "Fajã dos Padres",   km: 11.5, icon: "cove" },
    { id: "brava",    name: "Ribeira Brava",     km: 14,   icon: "boat" },
    { id: "sol",      name: "Ponta do Sol",      km: 17.5, icon: "sun" },
  ];

  var VARIANTS = {
    "day-trip/ribeira-brava": {
      photo: "assets/exp-coves.jpg",
      alt: "The Chifbay boat from straight above, guests at the swim platform",
      route: ["funchal", "camara", "girao", "faja", "brava"],
    },
    "day-trip/ponta-do-sol": {
      photo: "assets/ponta-do-sol.jpg",
      alt: "The coast towards Ponta do Sol at sunset, seen from the boat",
      route: ["funchal", "camara", "girao", "faja", "brava", "sol"],
    },
    "day-trip/four-hours": {
      photo: "assets/g-cliffs.jpg",
      alt: "The Chifbay boat running along the coast of Madeira",
      route: ["funchal", "camara", "girao", "faja", "brava", "sol"],
    },
    "sunset/cabo-girao": {
      photo: "assets/exp-sunset.jpg",
      alt: "Two guests at the table on the Chifbay boat as the sun goes down",
      route: ["funchal", "camara", "girao"],
    },
    "sunset/ribeira-brava": {
      photo: "assets/g-silhouette.jpg",
      alt: "The Chifbay boat alone on the sea at sunset",
      route: ["funchal", "camara", "girao", "faja", "brava"],
    },
    "sunrise/cabo-girao": {
      photo: "assets/exp-sunrise.jpg",
      alt: "The Chifbay boat on flat water in soft pink light, the cliffs behind",
      route: ["funchal", "camara", "girao"],
    },
    "sunrise/ribeira-brava": {
      photo: "assets/g-sunrise.jpg",
      alt: "The Chifbay boat from above, on a sea with pink reflections",
      route: ["funchal", "camara", "girao", "faja", "brava"],
    },
  };

  /* Header photo and words for each page. `all` is the page that sells both. */
  var PAGES = {
    "day-trip": { photo: "assets/exp-coves.jpg" },
    "sunset":   { photo: "assets/exp-sunset.jpg" },
    "sunrise":  { photo: "assets/exp-sunrise.jpg" },
    "all":      { photo: "assets/exp-coastal.jpg" },
  };

  /* ------------------------------------------------------------------ words
     English is the source. A missing key in any other language falls back to
     English, so a half-finished translation can never blank the page out. */
  var EN = {
    // stop captions — the place names themselves are never translated
    "stop.funchal": "Cast off",
    "stop.camara":  "Fishing village",
    "stop.girao":   "580 m cliff · drone",
    "stop.faja":    "Cove with no road in",
    "stop.brava":   "Seafront town",
    "stop.sol":     "Sun-trap village",
    "stop.turn":    "We turn here",

    // One-line description per option. Overrides the blurb the Worker sends,
    // so wording changes never touch the payment Worker.
    "blurb.day-trip/ribeira-brava":
      "C\u00e2mara de Lobos, the drone at Cabo Gir\u00e3o, swim and paddle at Faj\u00e3 dos Padres.",
    "blurb.day-trip/ponta-do-sol":
      "The long day trip: everything in To Ribeira Brava, then 30 minutes further west to Ponta do Sol.",
    "blurb.day-trip/four-hours":
      "Our longest day: everything in To Ponta do Sol, with a whole extra hour to swim, paddle and stop where you like.",
    "blurb.sunset/cabo-girao":
      "The west coast as the light turns, drinks and food on deck, the drone at Cabo Gir\u00e3o.",
    "blurb.sunset/ribeira-brava":
      "The longer run, out past Cabo Gir\u00e3o to Ribeira Brava and back into a lit-up Funchal.",

    // what you actually do, per option
    "hl.day-trip/ribeira-brava": [
      "Swim, jump in and paddle at Fajã dos Padres",
      "Insta360 360° video, drone footage (weather allowing) and camera photos",
      "Drinks and food served on board",
    ],
    "hl.day-trip/ponta-do-sol": [
      "Everything in the To Ribeira Brava trip, then 30 minutes further west",
      "Insta360 360° video, drone footage (weather allowing) and camera photos",
      "Ponta do Sol, the furthest west we run",
    ],
    "hl.day-trip/four-hours": [
      "The whole coast west to Ponta do Sol, with no rush",
      "A whole extra hour for swimming, paddle and the coves you like best",
      "Insta360 360° video, drone footage (weather allowing) and camera photos",
    ],
    "hl.sunset/cabo-girao": [
      "Evening light under 580 metres of cliff",
      "Drinks and food served on deck, engine off",
      "Insta360 360° video, drone footage (weather allowing) and camera photos",
      "Open-throttle run back into a lit-up Funchal",
    ],
    "hl.sunset/ribeira-brava": [
      "Everything in the To Cabo Girão trip",
      "On past Fajã dos Padres to Ribeira Brava",
      "Thirty more minutes in the best light of the day",
    ],

    // page headers
    "page.day-trip.kicker": "The Day Trip · Funchal, Madeira",
    "page.day-trip.title":  "The day trip",
    "page.day-trip.sub":    "Câmara de Lobos, the drone at Cabo Girão, then swimming and paddle in water you can see the bottom of. Three lengths: you pick how far west we go and how long you stay.",
    "page.sunset.kicker":   "The Sunset Trip · Funchal, Madeira",
    "page.sunset.title":    "The sunset trip",
    "page.sunset.sub":      "The same west coast taken as the light turns. Drinks and food on deck, the drone over Cabo Girão, and the coast to your group alone.",
    "page.all.kicker":      "Private charter · Funchal, Madeira",
    "page.all.title":       "Book your boat",
    "page.all.sub":         "Seven ways to spend it, one flat price for the whole boat. Pick yours, pick a day, pay a 20% deposit by card: it takes about two minutes.",

    // the map
    "map.title":   "Where you actually go",
    "map.caption": "Everything is within {km} km west of Funchal — a stretch of coast with 580-metre cliffs, a cove with no road into it, and villages you can only really see from the water.",
    "map.west":    "West",
    "map.home":    "Home port",

    // steps
    "step.1.one":   "Choose your option",
    "step.1.all":   "Choose your trip",
    "step.1.sub":   "The whole boat is yours — never shared with another group.",
    "step.2":       "Pick your day",
    "step.2.sub":   "Days with a dot are open. Every time is Funchal time.",
    "step.3":       "Who is coming?",
    "step.3.sub":   "We only need this to meet you at the marina.",
    "step.4":       "Payment",
    "step.4.sub":   "Your slot is held for 30 minutes while you finish.",

    // controls
    "ui.loading":     "Loading the boat calendar…",
    "ui.checking":    "Checking the calendar…",
    "ui.continue":    "Continue",
    "ui.back":        "Back",
    "ui.change":      "Change option",
    "ui.choose":      "Choose this trip",
    "ui.chosen":      "Chosen",
    "ui.pay":         "Pay and confirm",
    "ui.payPart":      "Pay {now} now to book ({pct}% deposit), then {later} on the boat on the day of your trip",
    "ui.holding":     "Holding your slot…",
    "ui.book":        "Confirm my booking",
    "ui.booking":     "Booking your trip…",
    "ui.payOnBoard":  "Nothing to pay now. You pay {total} on the boat, on the day of your trip.",
    "ui.pickDay":     "Pick a day with a dot to see departure times.",
    "ui.funchalTime": "all times are Funchal time",
    "ui.wholeBoat":   "whole boat",
    "ui.upTo":        "Whole boat, up to {n} guests",
    "ui.departs":     "departs",
    "ui.backBy":      "back",
    "ui.onTheWater":  "on the water",
    "ui.hourOne":     "{n} hour",
    "ui.hourMany":    "{n} hours",
    "ui.or":          "or",
    "ui.from":        "From",
    "ui.duration":    "Duration",
    "ui.guests":      "Guests",
    "ui.upToShort":   "Up to {n}",
    "ui.name":        "Lead guest name",
    "ui.email":       "Email",
    "ui.phone":       "Phone (WhatsApp)",
    "found.ask": "How did you find us? (optional)",
    "found.pick": "Choose",
    "found.google": "Google search",
    "found.maps": "Google Maps",
    "found.ai": "ChatGPT or another AI",
    "found.instagram": "Instagram",
    "found.social": "Facebook or TikTok",
    "found.friend": "A friend",
    "found.hotel": "My hotel or host",
    "found.marina": "I saw the boat at the marina",
    "found.other": "Something else",
    "ui.guest1":      "{n} guest",
    "ui.guestN":      "{n} guests",
    "ui.safe":        "Free cancellation up to 24 hours before departure. Your card details go straight to Stripe and are never seen by us or stored on this site.",
    "ui.notReachable": "The booking system is not reachable right now. Please message us on WhatsApp and we will hold your date.",
    "ui.calFailed":   "Could not load the calendar. Please message us on WhatsApp.",
    "ui.retry":       "Try again",
    "ui.whatsapp":    "message us on WhatsApp",
    "ui.hoursShort":  "h",
    "ui.minsShort":   "min",
    "ui.currency":    "Show prices in",
    "ui.dayClosed":   "That day is not open for booking. The calendar has been refreshed.",
    "ui.monthEmpty": "No free day this month.",
    "ui.proof": "{r} from {n} verified reviews on Google, GetYourGuide and Tripadvisor",
    "ui.lastFree": "Bookings open up to {n} days ahead. Last free day:",
    "ui.nextFree": "Next free day:",
    "ui.noneFree": "No free date in the booking window right now. Please message us on WhatsApp and we will look for one.",
    "ui.taken": "That day is already booked. The closest free days:",
    "ui.skySun": "Sunset",
    "ui.skyGo": "Cast off",
    "ui.skyBack": "Back at the marina",
    "ui.skyNote": "The hour follows the sun: you are back 30 minutes after it sets. Funchal time.",
    "ui.sunsetRule": "back at the marina 30 minutes after sunset, all year",
    "ui.sunsetToday": "today {t}, back {b}",
    "blurb.sunrise/cabo-girao": "Out of Funchal before the sun, first light on the cliffs, food and drinks on deck, the drone at Cabo Girão.",
    "blurb.sunrise/ribeira-brava": "The longer run, on past Cabo Girão to Ribeira Brava while the coast wakes up.",
    "hl.sunrise/cabo-girao": ["First light on 580 metres of cliff", "Drinks and food served on deck, engine off", "Insta360 360° video, drone footage (weather allowing) and camera photos", "Back in Funchal with the whole day ahead of you"],
    "hl.sunrise/ribeira-brava": ["Everything in the To Cabo Girão trip", "On past Fajã dos Padres to Ribeira Brava", "Thirty more minutes in the morning light"],
    "ui.skyRise": "Sunrise",
    "ui.riseNote": "The hour follows the sun: you leave about 45 minutes before it rises. Funchal time. Book at least 12 hours ahead.",
    "ui.sunriseRule": "leaves about 45 minutes before sunrise, all year",
    "ui.sunriseNext": "tomorrow {t}, back {b}",
    // the booking on one screen (data-one)
    "ob.len": "How long?",
    "ob.day": "Which day?",
    "ob.pick": "Tap a day to see the hours.",
    "ob.seats": "How many of you?",
    "ob.now": "To pay now",
    "ob.board": "To pay on board",
    "ob.small": "Free cancellation up to 24 hours before departure. If the sea is not safe, we tell you and you choose another day.",
    "ob.gone": "Someone has just booked that day. Please choose another one.",
  };

  var LANGS = {
    fr: {
      "stop.funchal": "Le départ",
      "stop.camara":  "Village de pêcheurs",
      "stop.girao":   "Falaise de 580 m · drone",
      "stop.faja":    "Crique sans route",
      "stop.brava":   "Village en bord de mer",
      "stop.sol":     "Village le plus ensoleillé",
      "stop.turn":    "On fait demi-tour ici",
      "map.title":    "Où vous allez vraiment",
      "map.caption":  "Tout se trouve à moins de {km} km à l'ouest de Funchal — des falaises de 580 mètres, une crique sans route, et des villages qu'on ne voit bien que depuis l'eau.",
      "map.west":     "Ouest",
      "map.home":     "Port d'attache",
      "ui.loading":   "Chargement du calendrier…",
      "ui.continue":  "Continuer",
      "ui.back":      "Retour",
      "ui.pay":       "Payer et confirmer",
      "ui.payPart":   "Vous payez {now} maintenant pour réserver (acompte de {pct} %), puis {later} à bord le jour de la sortie",
      "ui.book":      "Confirmer ma réservation",
      "ui.booking":   "Réservation en cours…",
      "ui.payOnBoard": "Rien à payer maintenant. Vous réglez {total} à bord, le jour de la sortie.",
      "ui.currency":  "Afficher les prix en",
      "ui.dayClosed": "Cette date n'est pas ouverte à la réservation. Le calendrier a été mis à jour.",
      "ui.skySun": "Coucher du soleil",
      "ui.skyGo": "Départ",
      "ui.skyBack": "Retour au port",
      "ui.skyNote": "L'heure suit le soleil : vous rentrez 30 minutes après son coucher. Heure de Funchal.",
      "ui.sunsetRule": "retour au port 30 minutes après le coucher du soleil, toute l'année",
      "ui.sunsetToday": "aujourd'hui {t}, retour {b}",
      "ui.monthEmpty": "Aucun jour libre ce mois-ci.",
      "ui.proof": "{r} sur {n} avis vérifiés sur Google, GetYourGuide et Tripadvisor",
      "ui.lastFree": "On réserve jusqu'à {n} jours à l'avance. Dernier jour libre :",
      "ui.nextFree": "Prochain jour libre :",
      "ui.noneFree": "Aucune date libre pour le moment. Écrivez-nous sur WhatsApp et nous en chercherons une.",
      "ui.taken": "Ce jour est déjà réservé. Les jours libres les plus proches :",
      "ui.whatsapp": "WhatsApp",
      "ui.calFailed": "Impossible de charger le calendrier. Écrivez-nous sur WhatsApp.",
      "ui.retry": "Réessayer",
      // what you do, per option (English source: EN "hl.*")
      "hl.day-trip/ribeira-brava": ["Baignade, saut et paddle à la Fajã dos Padres", "Vidéo 360° Insta360, images de drone (si la météo le permet) et photos à l'appareil", "Boissons et repas servis à bord"],
      "hl.day-trip/ponta-do-sol": ["Tout le parcours jusqu'à Ribeira Brava, puis 30 minutes plus à l'ouest", "Vidéo 360° Insta360, images de drone (si la météo le permet) et photos à l'appareil", "Ponta do Sol, le point le plus à l'ouest"],
      "hl.day-trip/four-hours": ["Toute la côte jusqu'à Ponta do Sol, sans se presser", "Une heure de plus pour la baignade, le paddle et vos criques préférées", "Vidéo 360° Insta360, images de drone (si la météo le permet) et photos à l'appareil"],
      "hl.sunset/cabo-girao": ["La lumière du soir sous 580 mètres de falaise", "Boissons et repas servis sur le pont, moteur coupé", "Vidéo 360° Insta360, images de drone (si la météo le permet) et photos à l'appareil", "Retour plein gaz vers Funchal illuminée"],
      "hl.sunset/ribeira-brava": ["Tout le parcours jusqu'au Cabo Girão", "Plus loin, après la Fajã dos Padres, jusqu'à Ribeira Brava", "Trente minutes de plus dans la plus belle lumière du jour"],
      "blurb.sunrise/cabo-girao": "Départ de Funchal avant le soleil, première lumière sur les falaises, repas et boissons sur le pont, le drone au Cabo Girão.",
      "blurb.sunrise/ribeira-brava": "La version longue : après le Cabo Girão, jusqu'à Ribeira Brava pendant que la côte se réveille.",
      "hl.sunrise/cabo-girao": ["La première lumière sur 580 mètres de falaise", "Boissons et repas servis sur le pont, moteur coupé", "Vidéo 360° Insta360, images de drone (si la météo le permet) et photos à l'appareil", "Retour à Funchal avec toute la journée devant vous"],
      "hl.sunrise/ribeira-brava": ["Tout le parcours jusqu'au Cabo Girão", "Plus loin, après la Fajã dos Padres, jusqu'à Ribeira Brava", "Trente minutes de plus dans la lumière du matin"],
      "ui.skyRise": "Lever du soleil",
      "ui.riseNote": "L'heure suit le soleil : vous partez environ 45 minutes avant son lever. Heure de Funchal. À réserver au moins 12 heures avant.",
      "ui.sunriseRule": "départ environ 45 minutes avant le lever du soleil, toute l'année",
      "ui.sunriseNext": "demain {t}, retour {b}",
      "ob.len": "Quelle durée ?",
      "ob.day": "Quel jour ?",
      "ob.pick": "Touchez un jour pour voir les heures.",
      "ob.seats": "Combien êtes-vous ?",
      "ob.now": "À payer maintenant",
      "ob.board": "À payer à bord",
      "ob.small": "Annulation gratuite jusqu'à 24 heures avant le départ. Si la mer n'est pas sûre, on vous prévient et vous choisissez un autre jour.",
      "ob.gone": "Quelqu'un vient de réserver ce jour. Choisissez-en un autre.",
      "ui.name": "Votre nom",
      "ui.email": "E-mail",
      "ui.phone": "Téléphone (WhatsApp)",
      "found.ask": "Comment nous avez-vous trouvés ? (facultatif)",
      "found.pick": "Choisir",
      "found.google": "Recherche Google",
      "found.maps": "Google Maps",
      "found.ai": "ChatGPT ou une autre IA",
      "found.instagram": "Instagram",
      "found.social": "Facebook ou TikTok",
      "found.friend": "Un ami",
      "found.hotel": "Mon hôtel ou mon hôte",
      "found.marina": "J'ai vu le bateau à la marina",
      "found.other": "Autre",
      "ui.guests": "Personnes",
      "ui.guest1": "{n} personne",
      "ui.guestN": "{n} personnes",
      "ui.checking": "Recherche des jours libres…",
      "ui.notReachable": "La réservation ne répond pas pour le moment. Écrivez-nous sur WhatsApp et nous gardons votre date.",
    },
    de: {
      "stop.funchal": "Ablegen",
      "stop.camara":  "Fischerdorf",
      "stop.girao":   "580 m Steilküste · Drohne",
      "stop.faja":    "Bucht ohne Straße",
      "stop.brava":   "Ort am Wasser",
      "stop.sol":     "Sonnendorf",
      "stop.turn":    "Hier drehen wir um",
      "map.title":    "Wohin es wirklich geht",
      "map.caption":  "Alles liegt keine {km} km westlich von Funchal — 580 Meter hohe Klippen, eine Bucht ohne Straße und Orte, die man nur vom Wasser aus richtig sieht.",
      "map.west":     "Westen",
      "map.home":     "Heimathafen",
      "ui.loading":   "Bootskalender wird geladen…",
      "ui.continue":  "Weiter",
      "ui.back":      "Zurück",
      "ui.pay":       "Bezahlen und buchen",
      "ui.payPart":   "Sie zahlen jetzt {now} zur Buchung ({pct} % Anzahlung), die restlichen {later} an Bord am Tag der Fahrt",
      "ui.book":      "Buchung bestätigen",
      "ui.booking":   "Ihre Buchung läuft…",
      "ui.payOnBoard": "Jetzt nichts zu zahlen. Sie zahlen {total} an Bord, am Tag der Fahrt.",
      "ui.currency":  "Preise anzeigen in",
      "ui.dayClosed": "Dieser Tag ist nicht buchbar. Der Kalender wurde aktualisiert.",
      "ui.skySun": "Sonnenuntergang",
      "ui.skyGo": "Abfahrt",
      "ui.skyBack": "Zurück im Hafen",
      "ui.skyNote": "Die Uhrzeit folgt der Sonne: Sie sind 30 Minuten nach Sonnenuntergang zurück. Ortszeit Funchal.",
      "ui.sunsetRule": "zurück im Hafen 30 Minuten nach Sonnenuntergang, das ganze Jahr",
      "ui.sunsetToday": "heute {t}, zurück {b}",
      "ui.monthEmpty": "Kein freier Tag in diesem Monat.",
      "ui.proof": "{r} aus {n} verifizierten Bewertungen auf Google, GetYourGuide und Tripadvisor",
      "ui.lastFree": "Buchbar bis {n} Tage im Voraus. Letzter freier Tag:",
      "ui.nextFree": "Nächster freier Tag:",
      "ui.noneFree": "Gerade kein freies Datum. Schreiben Sie uns auf WhatsApp, wir suchen eines.",
      "ui.taken": "Dieser Tag ist schon gebucht. Die nächsten freien Tage:",
      "ui.whatsapp": "WhatsApp",
      "ui.calFailed": "Der Kalender konnte nicht geladen werden. Schreiben Sie uns auf WhatsApp.",
      "ui.retry": "Erneut versuchen",
      // what you do, per option (English source: EN "hl.*")
      "hl.day-trip/ribeira-brava": ["Baden, Springen und Paddeln an der Fajã dos Padres", "Insta360-360°-Video, Drohnenaufnahmen (wenn das Wetter es erlaubt) und Kamerafotos", "Getränke und Essen an Bord"],
      "hl.day-trip/ponta-do-sol": ["Alles aus der Fahrt bis Ribeira Brava, dann 30 Minuten weiter nach Westen", "Insta360-360°-Video, Drohnenaufnahmen (wenn das Wetter es erlaubt) und Kamerafotos", "Ponta do Sol, unser westlichster Punkt"],
      "hl.day-trip/four-hours": ["Die ganze Küste bis Ponta do Sol, ohne Eile", "Eine ganze Stunde mehr zum Schwimmen, Paddeln und für Ihre Lieblingsbuchten", "Insta360-360°-Video, Drohnenaufnahmen (wenn das Wetter es erlaubt) und Kamerafotos"],
      "hl.sunset/cabo-girao": ["Abendlicht unter 580 Meter hohen Klippen", "Getränke und Essen an Deck, Motor aus", "Insta360-360°-Video, Drohnenaufnahmen (wenn das Wetter es erlaubt) und Kamerafotos", "Mit Vollgas zurück ins beleuchtete Funchal"],
      "hl.sunset/ribeira-brava": ["Alles aus der Fahrt bis Cabo Girão", "Weiter an der Fajã dos Padres vorbei bis Ribeira Brava", "Dreißig Minuten mehr im schönsten Licht des Tages"],
      "blurb.sunrise/cabo-girao": "Noch vor der Sonne aus Funchal hinaus, erstes Licht auf den Klippen, Essen und Getränke an Deck, die Drohne am Cabo Girão.",
      "blurb.sunrise/ribeira-brava": "Die längere Fahrt: am Cabo Girão vorbei bis Ribeira Brava, während die Küste aufwacht.",
      "hl.sunrise/cabo-girao": ["Erstes Licht auf 580 Meter hohen Klippen", "Getränke und Essen an Deck, Motor aus", "Insta360-360°-Video, Drohnenaufnahmen (wenn das Wetter es erlaubt) und Kamerafotos", "Zurück in Funchal, und der ganze Tag liegt noch vor Ihnen"],
      "hl.sunrise/ribeira-brava": ["Alles aus der Fahrt bis Cabo Girão", "Weiter an der Fajã dos Padres vorbei bis Ribeira Brava", "Dreißig Minuten mehr im Morgenlicht"],
      "ui.skyRise": "Sonnenaufgang",
      "ui.riseNote": "Die Uhrzeit folgt der Sonne: Abfahrt ist etwa 45 Minuten vor Sonnenaufgang. Ortszeit Funchal. Bitte mindestens 12 Stunden vorher buchen.",
      "ui.sunriseRule": "Abfahrt etwa 45 Minuten vor Sonnenaufgang, das ganze Jahr",
      "ui.sunriseNext": "morgen {t}, zurück {b}",
      "ob.len": "Wie lange?",
      "ob.day": "Welcher Tag?",
      "ob.pick": "Tippen Sie auf einen Tag, um die Uhrzeiten zu sehen.",
      "ob.seats": "Wie viele sind Sie?",
      "ob.now": "Jetzt zu zahlen",
      "ob.board": "An Bord zu zahlen",
      "ob.small": "Kostenlose Stornierung bis 24 Stunden vor der Abfahrt. Ist das Meer nicht sicher, melden wir uns und Sie wählen einen anderen Tag.",
      "ob.gone": "Dieser Tag wurde gerade gebucht. Bitte wählen Sie einen anderen.",
      "ui.name": "Ihr Name",
      "ui.email": "E-Mail",
      "ui.phone": "Telefon (WhatsApp)",
      "found.ask": "Wie haben Sie uns gefunden? (freiwillig)",
      "found.pick": "Auswählen",
      "found.google": "Google-Suche",
      "found.maps": "Google Maps",
      "found.ai": "ChatGPT oder eine andere KI",
      "found.instagram": "Instagram",
      "found.social": "Facebook oder TikTok",
      "found.friend": "Freunde",
      "found.hotel": "Hotel oder Gastgeber",
      "found.marina": "Ich habe das Boot im Hafen gesehen",
      "found.other": "Etwas anderes",
      "ui.guests": "Personen",
      "ui.guest1": "{n} Person",
      "ui.guestN": "{n} Personen",
      "ui.checking": "Freie Tage werden gesucht…",
      "ui.notReachable": "Die Buchung ist gerade nicht erreichbar. Schreiben Sie uns auf WhatsApp, wir halten Ihren Tag frei.",
    },
    pt: {
      "stop.funchal": "Partida",
      "stop.camara":  "Vila piscatória",
      "stop.girao":   "Falésia de 580 m · drone",
      "stop.faja":    "Enseada sem estrada",
      "stop.brava":   "Vila à beira-mar",
      "stop.sol":     "Vila mais soalheira",
      "stop.turn":    "Viramos aqui",
      "map.title":    "Para onde vai mesmo",
      "map.caption":  "Está tudo a menos de {km} km a oeste do Funchal — falésias de 580 metros, uma enseada sem estrada e vilas que só se veem bem do mar.",
      "map.west":     "Oeste",
      "map.home":     "Porto de origem",
      "ui.loading":   "A carregar o calendário…",
      "ui.continue":  "Continuar",
      "ui.back":      "Voltar",
      "ui.pay":       "Pagar e confirmar",
      "ui.payPart":   "Paga {now} agora para reservar (sinal de {pct}%) e {later} a bordo no dia do passeio",
      "ui.book":      "Confirmar a reserva",
      "ui.booking":   "A reservar…",
      "ui.payOnBoard": "Nada a pagar agora. Paga {total} a bordo, no dia do passeio.",
      "ui.currency":  "Mostrar preços em",
      "ui.dayClosed": "Esse dia não está disponível para reserva. O calendário foi atualizado.",
      "ui.skySun": "Pôr do sol",
      "ui.skyGo": "Partida",
      "ui.skyBack": "Regresso à marina",
      "ui.skyNote": "A hora segue o sol: regressa 30 minutos depois de ele se pôr. Hora do Funchal.",
      "ui.sunsetRule": "regresso à marina 30 minutos depois do pôr do sol, todo o ano",
      "ui.sunsetToday": "hoje {t}, regresso {b}",
      "ui.monthEmpty": "Nenhum dia livre este mês.",
      "ui.proof": "{r} em {n} avaliações verificadas no Google, GetYourGuide e Tripadvisor",
      "ui.lastFree": "Reservas até {n} dias de antecedência. Último dia livre:",
      "ui.nextFree": "Próximo dia livre:",
      "ui.noneFree": "Nenhuma data livre de momento. Escreva-nos no WhatsApp e procuramos uma.",
      "ui.taken": "Esse dia já está reservado. Os dias livres mais próximos:",
      "ui.whatsapp": "WhatsApp",
      "ui.calFailed": "Não foi possível carregar o calendário. Escreva-nos pelo WhatsApp.",
      "ui.retry": "Tentar de novo",
      // what you do, per option (English source: EN "hl.*")
      "hl.day-trip/ribeira-brava": ["Banho, saltos e paddle na Fajã dos Padres", "Vídeo 360° Insta360, imagens de drone (se o tempo permitir) e fotos de câmara", "Bebidas e comida servidas a bordo"],
      "hl.day-trip/ponta-do-sol": ["Tudo do passeio até à Ribeira Brava, e mais 30 minutos para oeste", "Vídeo 360° Insta360, imagens de drone (se o tempo permitir) e fotos de câmara", "Ponta do Sol, o ponto mais a oeste"],
      "hl.day-trip/four-hours": ["Toda a costa até à Ponta do Sol, sem pressa", "Mais uma hora inteira para nadar, fazer paddle e parar nas enseadas de que mais gostar", "Vídeo 360° Insta360, imagens de drone (se o tempo permitir) e fotos de câmara"],
      "hl.sunset/cabo-girao": ["A luz do fim do dia sob 580 metros de falésia", "Bebidas e comida servidas no convés, motor desligado", "Vídeo 360° Insta360, imagens de drone (se o tempo permitir) e fotos de câmara", "Regresso a toda a velocidade até um Funchal iluminado"],
      "hl.sunset/ribeira-brava": ["Tudo do passeio até ao Cabo Girão", "Mais além da Fajã dos Padres, até à Ribeira Brava", "Mais trinta minutos na melhor luz do dia"],
      "blurb.sunrise/cabo-girao": "Saída do Funchal antes do sol, a primeira luz nas falésias, comida e bebidas no convés, o drone no Cabo Girão.",
      "blurb.sunrise/ribeira-brava": "O passeio mais longo: depois do Cabo Girão, até à Ribeira Brava, enquanto a costa acorda.",
      "hl.sunrise/cabo-girao": ["A primeira luz em 580 metros de falésia", "Bebidas e comida servidas no convés, motor desligado", "Vídeo 360° Insta360, imagens de drone (se o tempo permitir) e fotos de câmara", "De volta ao Funchal com o dia inteiro pela frente"],
      "hl.sunrise/ribeira-brava": ["Tudo do passeio até ao Cabo Girão", "Mais além da Fajã dos Padres, até à Ribeira Brava", "Mais trinta minutos na luz da manhã"],
      "ui.skyRise": "Nascer do sol",
      "ui.riseNote": "A hora segue o sol: a partida é cerca de 45 minutos antes de ele nascer. Hora do Funchal. Reserve com pelo menos 12 horas de antecedência.",
      "ui.sunriseRule": "partida cerca de 45 minutos antes do nascer do sol, todo o ano",
      "ui.sunriseNext": "amanhã {t}, regresso {b}",
      "ob.len": "Quanto tempo?",
      "ob.day": "Que dia?",
      "ob.pick": "Toque num dia para ver as horas.",
      "ob.seats": "Quantas pessoas?",
      "ob.now": "A pagar agora",
      "ob.board": "A pagar a bordo",
      "ob.small": "Cancelamento gratuito até 24 horas antes da partida. Se o mar não estiver seguro, avisamos e escolhe outro dia.",
      "ob.gone": "Esse dia acabou de ser reservado. Escolha outro.",
      "ui.name": "O seu nome",
      "ui.email": "Email",
      "ui.phone": "Telemóvel (WhatsApp)",
      "found.ask": "Como nos encontrou? (opcional)",
      "found.pick": "Escolher",
      "found.google": "Pesquisa no Google",
      "found.maps": "Google Maps",
      "found.ai": "ChatGPT ou outra IA",
      "found.instagram": "Instagram",
      "found.social": "Facebook ou TikTok",
      "found.friend": "Um amigo",
      "found.hotel": "O meu hotel ou anfitrião",
      "found.marina": "Vi o barco na marina",
      "found.other": "Outra forma",
      "ui.guests": "Pessoas",
      "ui.guest1": "{n} pessoa",
      "ui.guestN": "{n} pessoas",
      "ui.checking": "A procurar os dias livres…",
      "ui.notReachable": "As reservas não respondem de momento. Escreva-nos no WhatsApp e guardamos a sua data.",
    },
    es: {
      "stop.funchal": "Salida",
      "stop.camara":  "Pueblo pesquero",
      "stop.girao":   "Acantilado de 580 m · dron",
      "stop.faja":    "Cala sin carretera",
      "stop.brava":   "Pueblo junto al mar",
      "stop.sol":     "El pueblo más soleado",
      "stop.turn":    "Damos la vuelta aquí",
      "map.title":    "Adónde vas de verdad",
      "map.caption":  "Todo está a menos de {km} km al oeste de Funchal — acantilados de 580 metros, una cala sin carretera y pueblos que solo se ven bien desde el agua.",
      "map.west":     "Oeste",
      "map.home":     "Puerto base",
      "ui.loading":   "Cargando el calendario…",
      "ui.continue":  "Continuar",
      "ui.back":      "Volver",
      "ui.pay":       "Pagar y confirmar",
      "ui.payPart":   "Pagas {now} ahora para reservar (señal del {pct} %) y {later} a bordo el día de la salida",
      "ui.book":      "Confirmar mi reserva",
      "ui.booking":   "Reservando…",
      "ui.payOnBoard": "Nada que pagar ahora. Pagas {total} a bordo, el día de la salida.",
      "ui.currency":  "Mostrar precios en",
      "ui.dayClosed": "Ese día no está disponible para reservar. El calendario se ha actualizado.",
      "ui.skySun": "Puesta de sol",
      "ui.skyGo": "Salida",
      "ui.skyBack": "Vuelta al puerto",
      "ui.skyNote": "La hora sigue al sol: vuelves 30 minutos después de que se ponga. Hora de Funchal.",
      "ui.sunsetRule": "vuelta al puerto 30 minutos después de la puesta de sol, todo el año",
      "ui.sunsetToday": "hoy {t}, vuelta {b}",
      "ui.monthEmpty": "Ningún día libre este mes.",
      "ui.proof": "{r} de {n} opiniones verificadas en Google, GetYourGuide y Tripadvisor",
      "ui.lastFree": "Se reserva hasta {n} días antes. Último día libre:",
      "ui.nextFree": "Próximo día libre:",
      "ui.noneFree": "Ahora no hay fechas libres. Escríbenos por WhatsApp y buscamos una.",
      "ui.taken": "Ese día ya está reservado. Los días libres más cercanos:",
      "ui.whatsapp": "WhatsApp",
      "ui.calFailed": "No se pudo cargar el calendario. Escríbenos por WhatsApp.",
      "ui.retry": "Reintentar",
      // what you do, per option (English source: EN "hl.*")
      "hl.day-trip/ribeira-brava": ["Baño, saltos y paddle en Fajã dos Padres", "Vídeo 360° Insta360, imágenes de dron (si el tiempo lo permite) y fotos con cámara", "Bebidas y comida servidas a bordo"],
      "hl.day-trip/ponta-do-sol": ["Todo lo de la salida hasta Ribeira Brava, y 30 minutos más al oeste", "Vídeo 360° Insta360, imágenes de dron (si el tiempo lo permite) y fotos con cámara", "Ponta do Sol, el punto más al oeste"],
      "hl.day-trip/four-hours": ["Toda la costa hasta Ponta do Sol, sin prisas", "Una hora entera más para nadar, hacer paddle y parar en las calas que más te gusten", "Vídeo 360° Insta360, imágenes de dron (si el tiempo lo permite) y fotos con cámara"],
      "hl.sunset/cabo-girao": ["La luz de la tarde bajo 580 metros de acantilado", "Bebidas y comida en cubierta, motor apagado", "Vídeo 360° Insta360, imágenes de dron (si el tiempo lo permite) y fotos con cámara", "Vuelta a todo gas hacia un Funchal iluminado"],
      "hl.sunset/ribeira-brava": ["Todo lo de la salida hasta Cabo Girão", "Más allá de Fajã dos Padres, hasta Ribeira Brava", "Treinta minutos más con la mejor luz del día"],
      "blurb.sunrise/cabo-girao": "Salimos de Funchal antes que el sol, primera luz en los acantilados, comida y bebidas en cubierta, el dron en Cabo Girão.",
      "blurb.sunrise/ribeira-brava": "La salida más larga: pasado Cabo Girão, hasta Ribeira Brava, mientras la costa se despierta.",
      "hl.sunrise/cabo-girao": ["La primera luz sobre 580 metros de acantilado", "Bebidas y comida en cubierta, motor apagado", "Vídeo 360° Insta360, imágenes de dron (si el tiempo lo permite) y fotos con cámara", "De vuelta en Funchal con todo el día por delante"],
      "hl.sunrise/ribeira-brava": ["Todo lo de la salida hasta Cabo Girão", "Más allá de Fajã dos Padres, hasta Ribeira Brava", "Treinta minutos más con la luz de la mañana"],
      "ui.skyRise": "Amanecer",
      "ui.riseNote": "La hora sigue al sol: sales unos 45 minutos antes de que amanezca. Hora de Funchal. Reserva con al menos 12 horas de antelación.",
      "ui.sunriseRule": "salida unos 45 minutos antes del amanecer, todo el año",
      "ui.sunriseNext": "mañana {t}, vuelta {b}",
      "ob.len": "¿Cuánto tiempo?",
      "ob.day": "¿Qué día?",
      "ob.pick": "Toca un día para ver las horas.",
      "ob.seats": "¿Cuántos sois?",
      "ob.now": "A pagar ahora",
      "ob.board": "A pagar a bordo",
      "ob.small": "Cancelación gratuita hasta 24 horas antes de la salida. Si el mar no es seguro, te avisamos y eliges otro día.",
      "ob.gone": "Alguien acaba de reservar ese día. Elige otro.",
      "ui.name": "Tu nombre",
      "ui.email": "Email",
      "ui.phone": "Teléfono (WhatsApp)",
      "found.ask": "¿Cómo nos ha encontrado? (opcional)",
      "found.pick": "Elegir",
      "found.google": "Búsqueda en Google",
      "found.maps": "Google Maps",
      "found.ai": "ChatGPT u otra IA",
      "found.instagram": "Instagram",
      "found.social": "Facebook o TikTok",
      "found.friend": "Un amigo",
      "found.hotel": "Mi hotel o anfitrión",
      "found.marina": "Vi el barco en el puerto",
      "found.other": "Otro",
      "ui.guests": "Personas",
      "ui.guest1": "{n} persona",
      "ui.guestN": "{n} personas",
      "ui.checking": "Buscando días libres…",
      "ui.notReachable": "Las reservas no responden ahora mismo. Escríbenos por WhatsApp y te guardamos la fecha.",
    },
    it: {
      "stop.funchal": "Partenza",
      "stop.camara":  "Borgo di pescatori",
      "stop.girao":   "Falesia di 580 m · drone",
      "stop.faja":    "Cala senza strada",
      "stop.brava":   "Paese sul mare",
      "stop.sol":     "Il paese più soleggiato",
      "stop.turn":    "Qui si torna indietro",
      "map.title":    "Dove si va davvero",
      "map.caption":  "È tutto entro {km} km a ovest di Funchal — falesie di 580 metri, una cala senza strada e paesi che si vedono bene solo dall'acqua.",
      "map.west":     "Ovest",
      "map.home":     "Porto di partenza",
      "ui.loading":   "Caricamento del calendario…",
      "ui.continue":  "Continua",
      "ui.back":      "Indietro",
      "ui.pay":       "Paga e conferma",
      "ui.payPart":   "Paghi {now} ora per prenotare (acconto del {pct}%) e {later} a bordo il giorno della gita",
      "ui.book":      "Conferma la prenotazione",
      "ui.booking":   "Prenotazione in corso…",
      "ui.payOnBoard": "Niente da pagare ora. Paghi {total} a bordo, il giorno della gita.",
      "ui.currency":  "Mostra i prezzi in",
      "ui.dayClosed": "Quel giorno non è prenotabile. Il calendario è stato aggiornato.",
      "ui.skySun": "Tramonto",
      "ui.skyGo": "Partenza",
      "ui.skyBack": "Rientro in porto",
      "ui.skyNote": "L'orario segue il sole: rientri 30 minuti dopo il tramonto. Ora di Funchal.",
      "ui.sunsetRule": "rientro in porto 30 minuti dopo il tramonto, tutto l'anno",
      "ui.sunsetToday": "oggi {t}, rientro {b}",
      "ui.monthEmpty": "Nessun giorno libero questo mese.",
      "ui.proof": "{r} su {n} recensioni verificate su Google, GetYourGuide e Tripadvisor",
      "ui.lastFree": "Si prenota fino a {n} giorni prima. Ultimo giorno libero:",
      "ui.nextFree": "Prossimo giorno libero:",
      "ui.noneFree": "Al momento nessuna data libera. Scriveteci su WhatsApp e ne cerchiamo una.",
      "ui.taken": "Quel giorno è già prenotato. I giorni liberi più vicini:",
      "ui.whatsapp": "WhatsApp",
      "ui.calFailed": "Impossibile caricare il calendario. Scrivici su WhatsApp.",
      "ui.retry": "Riprova",
      // what you do, per option (English source: EN "hl.*")
      "hl.day-trip/ribeira-brava": ["Bagno, tuffi e paddle alla Fajã dos Padres", "Video 360° Insta360, riprese con drone (meteo permettendo) e foto con fotocamera", "Bevande e cibo serviti a bordo"],
      "hl.day-trip/ponta-do-sol": ["Tutto il percorso fino a Ribeira Brava, poi 30 minuti più a ovest", "Video 360° Insta360, riprese con drone (meteo permettendo) e foto con fotocamera", "Ponta do Sol, il punto più a ovest"],
      "hl.day-trip/four-hours": ["Tutta la costa fino a Ponta do Sol, senza fretta", "Un'ora intera in più per nuotare, fare paddle e fermarsi nelle calette preferite", "Video 360° Insta360, riprese con drone (meteo permettendo) e foto con fotocamera"],
      "hl.sunset/cabo-girao": ["La luce della sera sotto 580 metri di falesia", "Bevande e cibo in coperta, motore spento", "Video 360° Insta360, riprese con drone (meteo permettendo) e foto con fotocamera", "Rientro a tutto gas verso Funchal illuminata"],
      "hl.sunset/ribeira-brava": ["Tutto il percorso fino a Cabo Girão", "Oltre la Fajã dos Padres, fino a Ribeira Brava", "Trenta minuti in più nella luce più bella del giorno"],
      "blurb.sunrise/cabo-girao": "Fuori da Funchal prima del sole, la prima luce sulle falesie, cibo e bevande in coperta, il drone a Cabo Girão.",
      "blurb.sunrise/ribeira-brava": "L'uscita più lunga: oltre Cabo Girão, fino a Ribeira Brava, mentre la costa si sveglia.",
      "hl.sunrise/cabo-girao": ["La prima luce su 580 metri di falesia", "Bevande e cibo in coperta, motore spento", "Video 360° Insta360, riprese con drone (meteo permettendo) e foto con fotocamera", "Di nuovo a Funchal con tutta la giornata davanti"],
      "hl.sunrise/ribeira-brava": ["Tutto il percorso fino a Cabo Girão", "Oltre la Fajã dos Padres, fino a Ribeira Brava", "Trenta minuti in più nella luce del mattino"],
      "ui.skyRise": "Alba",
      "ui.riseNote": "L'orario segue il sole: si parte circa 45 minuti prima dell'alba. Ora di Funchal. Prenotare almeno 12 ore prima.",
      "ui.sunriseRule": "partenza circa 45 minuti prima dell'alba, tutto l'anno",
      "ui.sunriseNext": "domani {t}, rientro {b}",
      "ob.len": "Quanto tempo?",
      "ob.day": "Che giorno?",
      "ob.pick": "Tocca un giorno per vedere gli orari.",
      "ob.seats": "In quanti siete?",
      "ob.now": "Da pagare ora",
      "ob.board": "Da pagare a bordo",
      "ob.small": "Cancellazione gratuita fino a 24 ore prima della partenza. Se il mare non è sicuro, vi avvisiamo e scegliete un altro giorno.",
      "ob.gone": "Qualcuno ha appena prenotato quel giorno. Scegline un altro.",
      "ui.name": "Il tuo nome",
      "ui.email": "Email",
      "ui.phone": "Telefono (WhatsApp)",
      "found.ask": "Come ci ha trovato? (facoltativo)",
      "found.pick": "Scegliere",
      "found.google": "Ricerca su Google",
      "found.maps": "Google Maps",
      "found.ai": "ChatGPT o un'altra IA",
      "found.instagram": "Instagram",
      "found.social": "Facebook o TikTok",
      "found.friend": "Un amico",
      "found.hotel": "Il mio hotel o host",
      "found.marina": "Ho visto la barca al porto",
      "found.other": "Altro",
      "ui.guests": "Persone",
      "ui.guest1": "{n} persona",
      "ui.guestN": "{n} persone",
      "ui.checking": "Cerco i giorni liberi…",
      "ui.notReachable": "Le prenotazioni non rispondono in questo momento. Scrivici su WhatsApp e ti teniamo la data.",
    },
  };

  /* Which language to speak. The booking pages are English pages, so this only
     kicks in when a locale page sends the visitor here with ?lang=fr. */
  function pickLang() {
    var q = /[?&]lang=([a-z]{2})/i.exec(location.search);
    var code = q ? q[1].toLowerCase() : (document.documentElement.lang || "en").slice(0, 2);
    return Object.prototype.hasOwnProperty.call(LANGS, code) ? code : "en";
  }

  var lang = pickLang();

  function t(key, vars) {
    var dict = LANGS[lang] || {};
    var s = Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : EN[key];
    if (s === undefined) return "";
    if (vars && typeof s === "string") {
      Object.keys(vars).forEach(function (k) {
        s = s.split("{" + k + "}").join(vars[k]);
      });
    }
    return s;
  }

  /* [iso2, dial code]. Flags are generated FROM the iso2 at render time
     (two regional-indicator codepoints = iso2 letters + 0x1F1E6-'A') rather
     than typed by hand — 190 hand-typed emoji is how one gets it wrong.
     Sorted by dial code within each block only for readability here; the UI
     sorts the actual list by country name. */
  var DIAL_CODES = [
    ["PT","351"],["GB","44"],["FR","33"],["DE","49"],["ES","34"],["IT","39"],
    ["US","1"],["CA","1"],["IE","353"],["NL","31"],["BE","32"],["CH","41"],
    ["AT","43"],["LU","352"],["MC","377"],["AD","376"],["SE","46"],["NO","47"],
    ["DK","45"],["FI","358"],["IS","354"],["PL","48"],["CZ","420"],["SK","421"],
    ["HU","36"],["RO","40"],["BG","359"],["GR","30"],["CY","357"],["MT","356"],
    ["HR","385"],["SI","386"],["RS","381"],["BA","387"],["ME","382"],["MK","389"],
    ["AL","355"],["XK","383"],["EE","372"],["LV","371"],["LT","370"],["UA","380"],
    ["BY","375"],["MD","373"],["RU","7"],["TR","90"],["IL","972"],["AE","971"],
    ["SA","966"],["QA","974"],["KW","965"],["BH","973"],["OM","968"],["JO","962"],
    ["LB","961"],["EG","20"],["MA","212"],["DZ","213"],["TN","216"],["LY","218"],
    ["ZA","27"],["NG","234"],["KE","254"],["GH","233"],["ET","251"],["TZ","255"],
    ["UG","256"],["CI","225"],["SN","221"],["CM","237"],["ZW","263"],["ZM","260"],
    ["MZ","258"],["AO","244"],["CV","238"],["NA","264"],["BW","267"],["RW","250"],
    ["IN","91"],["PK","92"],["BD","880"],["LK","94"],["NP","977"],["CN","86"],
    ["JP","81"],["KR","82"],["HK","852"],["MO","853"],["TW","886"],["SG","65"],
    ["MY","60"],["TH","66"],["VN","84"],["PH","63"],["ID","62"],["KH","855"],
    ["LA","856"],["MM","95"],["MN","976"],["KZ","7"],["UZ","998"],["AU","61"],
    ["NZ","64"],["FJ","679"],["PG","675"],["BR","55"],["AR","54"],["CL","56"],
    ["CO","57"],["PE","51"],["VE","58"],["EC","593"],["BO","591"],["PY","595"],
    ["UY","598"],["GY","592"],["SR","597"],["MX","52"],["GT","502"],["BZ","501"],
    ["SV","503"],["HN","504"],["NI","505"],["CR","506"],["PA","507"],["CU","53"],
    ["DO","1"],["HT","509"],["JM","1"],["TT","1"],["BB","1"],["BS","1"],
    ["IS","354"],["IQ","964"],["IR","98"],["AF","93"],["SY","963"],["YE","967"],
    ["GE","995"],["AM","374"],["AZ","994"],["KG","996"],["TJ","992"],["TM","993"],
  ];

  var seenIso = {};
  var DIAL_UNIQUE = DIAL_CODES.filter(function (r) {
    if (seenIso[r[0]]) return false;
    seenIso[r[0]] = 1;
    return true;
  });

  function flagOf(iso2) {
    if (!iso2 || iso2.length !== 2) return "";
    var A = 0x1f1e6, base = "A".charCodeAt(0);
    return String.fromCodePoint(A + (iso2.charCodeAt(0) - base)) +
           String.fromCodePoint(A + (iso2.charCodeAt(1) - base));
  }

  // English names, used for sort order and for the visible+searchable option
  // text — a phone country picker is understood everywhere by its flag and
  // its code, so this is the one part of the booking flow deliberately not
  // translated into the other five languages.
  var COUNTRY_NAME = {
    PT:"Portugal",GB:"United Kingdom",FR:"France",DE:"Germany",ES:"Spain",IT:"Italy",
    US:"United States",CA:"Canada",IE:"Ireland",NL:"Netherlands",BE:"Belgium",CH:"Switzerland",
    AT:"Austria",LU:"Luxembourg",MC:"Monaco",AD:"Andorra",SE:"Sweden",NO:"Norway",
    DK:"Denmark",FI:"Finland",IS:"Iceland",PL:"Poland",CZ:"Czechia",SK:"Slovakia",
    HU:"Hungary",RO:"Romania",BG:"Bulgaria",GR:"Greece",CY:"Cyprus",MT:"Malta",
    HR:"Croatia",SI:"Slovenia",RS:"Serbia",BA:"Bosnia and Herzegovina",ME:"Montenegro",MK:"North Macedonia",
    AL:"Albania",XK:"Kosovo",EE:"Estonia",LV:"Latvia",LT:"Lithuania",UA:"Ukraine",
    BY:"Belarus",MD:"Moldova",RU:"Russia",TR:"Türkiye",IL:"Israel",AE:"United Arab Emirates",
    SA:"Saudi Arabia",QA:"Qatar",KW:"Kuwait",BH:"Bahrain",OM:"Oman",JO:"Jordan",
    LB:"Lebanon",EG:"Egypt",MA:"Morocco",DZ:"Algeria",TN:"Tunisia",LY:"Libya",
    ZA:"South Africa",NG:"Nigeria",KE:"Kenya",GH:"Ghana",ET:"Ethiopia",TZ:"Tanzania",
    UG:"Uganda",CI:"Côte d'Ivoire",SN:"Senegal",CM:"Cameroon",ZW:"Zimbabwe",ZM:"Zambia",
    MZ:"Mozambique",AO:"Angola",CV:"Cabo Verde",NA:"Namibia",BW:"Botswana",RW:"Rwanda",
    IN:"India",PK:"Pakistan",BD:"Bangladesh",LK:"Sri Lanka",NP:"Nepal",CN:"China",
    JP:"Japan",KR:"South Korea",HK:"Hong Kong",MO:"Macao",TW:"Taiwan",SG:"Singapore",
    MY:"Malaysia",TH:"Thailand",VN:"Vietnam",PH:"Philippines",ID:"Indonesia",KH:"Cambodia",
    LA:"Laos",MM:"Myanmar",MN:"Mongolia",KZ:"Kazakhstan",UZ:"Uzbekistan",AU:"Australia",
    NZ:"New Zealand",FJ:"Fiji",PG:"Papua New Guinea",BR:"Brazil",AR:"Argentina",CL:"Chile",
    CO:"Colombia",PE:"Peru",VE:"Venezuela",EC:"Ecuador",BO:"Bolivia",PY:"Paraguay",
    UY:"Uruguay",GY:"Guyana",SR:"Suriname",MX:"Mexico",GT:"Guatemala",BZ:"Belize",
    SV:"El Salvador",HN:"Honduras",NI:"Nicaragua",CR:"Costa Rica",PA:"Panama",CU:"Cuba",
    DO:"Dominican Republic",HT:"Haiti",JM:"Jamaica",TT:"Trinidad and Tobago",BB:"Barbados",BS:"Bahamas",
    IQ:"Iraq",IR:"Iran",AF:"Afghanistan",SY:"Syria",YE:"Yemen",
    GE:"Georgia",AM:"Armenia",AZ:"Azerbaijan",KG:"Kyrgyzstan",TJ:"Tajikistan",TM:"Turkmenistan",
  };

  function dialList() {
    return DIAL_UNIQUE.map(function (r) {
      return { iso2: r[0], dial: r[1], flag: flagOf(r[0]), name: COUNTRY_NAME[r[0]] || r[0] };
    }).sort(function (a, b) { return a.name.localeCompare(b.name); });
  }

  /* Best guess at the visitor's own country, so their phone field opens on
     their real dial code instead of always defaulting to Portugal.
     navigator.language carries a region ("en-US" -> "US") on real browsers;
     Portugal is the fallback because that is where the boat actually is. */
  function guessCountry() {
    try {
      var langs = (navigator.languages && navigator.languages.length) ? navigator.languages : [navigator.language || ""];
      for (var i = 0; i < langs.length; i++) {
        var m = /-([A-Za-z]{2})$/.exec(langs[i] || "");
        if (m && COUNTRY_NAME[m[1].toUpperCase()]) return m[1].toUpperCase();
      }
    } catch (e) { /* navigator.languages can be unavailable in odd embeds */ }
    return "PT";
  }

  return {
    lang: lang,
    t: t,
    stops: STOPS,
    stop: function (id) {
      for (var i = 0; i < STOPS.length; i++) if (STOPS[i].id === id) return STOPS[i];
      return null;
    },
    variant: function (tripId, varId) { return VARIANTS[tripId + "/" + varId] || null; },
    /* Every stop the trips on THIS page actually reach, in coast order.
       The sunset packs both turn at Ribeira Brava, so a sunset page that drew
       the full stop list was promising Ponta do Sol, which no sunset trip goes
       anywhere near. Pass null on the page that sells everything. */
    stopsFor: function (tripId) {
      var seen = {};
      Object.keys(VARIANTS).forEach(function (key) {
        if (tripId && key.indexOf(tripId + "/") !== 0) return;
        VARIANTS[key].route.forEach(function (id) { seen[id] = 1; });
      });
      return STOPS.filter(function (s) { return seen[s.id]; }).map(function (s) { return s.id; });
    },
    highlights: function (tripId, varId) { return t("hl." + tripId + "/" + varId) || []; },
    page: function (which) { return PAGES[which] || PAGES.all; },
    dialCodes: dialList,
    guessCountry: guessCountry,
  };
})();
