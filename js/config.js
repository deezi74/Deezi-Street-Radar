/* Deezi Street Radar - settings.
 * Shared reports: the Firebase web app's apiKey and projectId below let every
 * driver using this app see each other's reports. Set firebase to null to keep reports
 * on each phone only. The Firebase web apiKey is not a secret; firestore.rules protects the data.
 */
window.RLM_CONFIG = {
  firebase: { apiKey: 'AIzaSyCfjr_zJ_KSo5GOh0-yhJtb_Q1OHnRlvu8', projectId: 'deezi-street-radar' }
};
