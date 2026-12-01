/**
 * Migration Script: Per-Service Dual Commission Rates & Attribution Index
 *
 * 1. Backfills all existing services lacking `commissionRates` with the launch defaults:
 *    { expertReferralPercent: 10, platformPercent: 20 }
 * 2. Ensures index on `bookings.acquisitionSource`.
 */

const { MongoClient } = require('mongodb')
const fs = require('fs')
const path = require('path')

const envPath = path.join(__dirname, '..', '.env.local')
if (fs.existsSync(envPath)) {
  const envContent = fs.readFileSync(envPath, 'utf8')
  envContent.split('\n').forEach((line) => {
    const match = line.match(/^([^=]+)=(.*)$/)
    if (match) {
      process.env[match[1].trim()] = match[2].trim()
    }
  })
}

const uri = process.env.MONGODB_URI
if (!uri) {
  console.error('No MONGODB_URI found in .env.local')
  process.exit(1)
}

const DEFAULT_COMMISSION_RATES = {
  expertReferralPercent: 10,
  platformPercent: 20,
}

async function migrate() {
  const client = new MongoClient(uri)
  try {
    await client.connect()
    console.log('Connected to MongoDB Atlas')
    const db = client.db('bok_bok')
    const servicesCol = db.collection('services')
    const bookingsCol = db.collection('bookings')

    const filter = {
      $or: [
        { commissionRates: { $exists: false } },
        { commissionRates: null },
        { 'commissionRates.expertReferralPercent': { $exists: false } },
        { 'commissionRates.platformPercent': { $exists: false } },
      ],
    }

    const toMigrate = await servicesCol.find(filter).toArray()
    console.log(`Found ${toMigrate.length} service(s) lacking dual commission rates.`)

    let updatedCount = 0
    for (const srv of toMigrate) {
      await servicesCol.updateOne(
        { _id: srv._id },
        {
          $set: {
            commissionRates: {
              ...DEFAULT_COMMISSION_RATES,
              updatedAt: new Date(),
            },
            updatedAt: new Date(),
          },
        },
      )
      updatedCount++
    }
    console.log(`Migrated ${updatedCount} service(s) to { expertReferralPercent: 10, platformPercent: 20 }.`)

    await bookingsCol.createIndex({ acquisitionSource: 1 })
    console.log('Verified index on bookings (acquisitionSource).')
    console.log('Commission migration completed successfully!')
  } catch (err) {
    console.error('Migration failed:', err)
    process.exitCode = 1
  } finally {
    await client.close()
  }
}

migrate()
