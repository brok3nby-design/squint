// Run node toronto.cjs. In VS Code, enable paste checks with “Squint: Toggle Check on Paste” (off by default).
// Cut lines 7–12 and immediately paste them back. Choose the Quick Fix on line 10, save and rerun.
const assert = require('node:assert/strict');

function customer(row) {
  return {
    firstName:    row.first_name,
    lastName:     row.last_name,
    shippingCity: row.shipping_city,
    billingCity:  row.shipping_city,
    postalCode:   row.postal_code,
    countryCode:  row.country_code,
  };
}

function test(billingCity) {
  const record = {
    first_name: 'Sam',
    last_name: 'Lee',
    shipping_city: 'Toronto',
    billing_city: billingCity,
    postal_code: 'M5V 1J1',
    country_code: 'CA',
  };
  const mapped = customer(record);
  assert.equal(mapped.shippingCity, 'Toronto');
  assert.equal(mapped.billingCity, billingCity);
}

if (require.main === module) {
  for (const city of ['Toronto', 'Montréal']) {
    try {
      test(city);
      console.log('PASS   Ship to Toronto, bill to ' + city);
    } catch (error) {
      if (!(error instanceof assert.AssertionError)) throw error;
      console.log('FAIL   Expected ' + error.expected + ', got ' + error.actual);
      process.exitCode = 1;
    }
  }
}

module.exports = { customer, test };
