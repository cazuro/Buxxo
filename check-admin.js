
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.join(__dirname, '.env') });

const User = require('./models/user');

mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/buxxo')
  .then(async () => {
    const adminEmail = "buxxos.sv@gmail.com";
    const user = await User.findOne({ email: adminEmail });
    if (user) {
      console.log(`ADMIN_EXISTS: YES (${adminEmail})`);
    } else {
      console.log(`ADMIN_EXISTS: NO (${adminEmail})`);
    }
    process.exit(0);
  })
  .catch(err => {
    console.error('ERROR:', err.message);
    process.exit(1);
  });
