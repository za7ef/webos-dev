// إشعارات محلية فقط: لا يدخل استحقاق الإشعارات الفورية (aps-environment) في التطبيق لأن SideStore وحسابات Apple المجانية لا توقّعه.
const { withEntitlementsPlist } = require('expo/config-plugins');
module.exports = function withNoPushEntitlement(config) {
  return withEntitlementsPlist(config, (c) => { delete c.modResults['aps-environment']; return c; });
};
