/* Deezi Street Radar - checked police stations for the Mississippi Coast (Hancock County and Pass Christian).
 * Each address comes from the agency's own website, checked Dec 11, 2026.
 * Inside AREA, these replace the OpenStreetMap police points, which can be out of date.
 * The app finds each address's map position with OpenStreetMap's Nominatim in the browser and saves it.
 * To add one: copy a line, change the fields, keep the source link.
 */
window.RLM_VERIFIED = {
  checked: '2026-12-11',
  // south, west, north, east
  AREA: [30.13, -89.73, 30.73, -89.18],
  police: [
    { id: 'bslpd', name: 'Bay St. Louis Police Department', street: '547 Main Street', city: 'Bay St. Louis', zip: '39520',
      phone: '228-255-9191', source: 'https://baystlouis-ms.gov/Police' },
    { id: 'hcso', name: 'Hancock County Sheriff\'s Office (Public Safety Complex)', street: '8450 Highway 90', city: 'Bay St. Louis', zip: '39520',
      source: 'https://hancockso.com/faqs.html' },
    { id: 'wpd', name: 'Waveland Police Department', street: '1602 McLaurin Street', city: 'Waveland', zip: '39576',
      source: 'https://waveland.ms.gov/police' },
    { id: 'pcpd', name: 'Pass Christian Police Department', street: '525 Espy Avenue', city: 'Pass Christian', zip: '39571',
      source: 'https://pass-christian.com/departments/police-department/' }
  ],
  // Mississippi bans speed and red-light cameras (Miss. Code 17-25-19), so mapped ones inside the state are left out.
  MS_BAN_SOURCE: 'https://law.justia.com/codes/mississippi/2019/title-17/chapter-25/section-17-25-19/',
  // rough outline of Mississippi [lat, lon]
  MS: [[35.0, -90.31], [35.0, -88.2], [34.0, -88.13], [33.0, -88.3], [32.0, -88.45], [31.0, -88.43], [30.37, -88.4],
    [30.2, -89.0], [30.16, -89.55], [30.5, -89.68], [31.0, -89.74], [31.0, -91.64], [31.6, -91.5], [32.0, -91.2],
    [32.5, -91.05], [33.0, -91.15], [33.5, -91.2], [34.0, -90.9], [34.5, -90.6], [35.0, -90.31]]
};
