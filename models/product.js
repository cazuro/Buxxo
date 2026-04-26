const mongoose = require("mongoose")

const specSchema = new mongoose.Schema(
  {
    label: { type: String, trim: true, default: "" },
    value: { type: String, trim: true, default: "" }
  },
  { _id: false }
)

const offerSchema = new mongoose.Schema(
  {
    offerId: { type: String, trim: true, default: "" },
    code: { type: String, trim: true, default: "" },
    condition: { type: String, trim: true, default: "" },
    storage: { type: String, trim: true, default: "" },
    carrier: { type: String, trim: true, default: "" },
    model: { type: String, trim: true, default: "" },
    color: { type: String, trim: true, default: "" },
    colorHex: { type: String, trim: true, default: "" },
    location: { type: String, trim: true, default: "" },
    warranty: { type: String, trim: true, default: "" },
    description: { type: String, trim: true, default: "" },
    images: { type: [String], default: [] },
    batteryHealth: { type: Number, min: 0, max: 100, default: null },
    price: { type: Number, min: 0, default: 0 },
    verified: { type: Boolean, default: false },
    sellerName: { type: String, trim: true, default: "" },
    sellerType: { type: String, trim: true, default: "" },
    sellerRating: { type: Number, min: 0, max: 5, default: 0 },
    sellerReviews: { type: Number, min: 0, default: 0 }
  },
  { _id: false }
)

const productSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    series: { type: String, trim: true, default: "iPhone Pro" },
    brand: { type: String, trim: true, default: "" },
    sectionSlug: { type: String, trim: true, lowercase: true, default: "" },
    price: { type: String, trim: true, default: "Consultar" },
    startingAt: { type: Number, min: 0, default: 0 },
    rating: { type: Number, min: 0, max: 5, default: 0 },
    reviewCount: { type: Number, min: 0, default: 0 },
    description: { type: String, trim: true, default: "" },
    images: { type: [String], default: [] },
    highlights: { type: [String], default: [] },
    specs: { type: [specSchema], default: [] },
    offers: { type: [offerSchema], default: [] }
  },
  { timestamps: true }
)

module.exports = mongoose.model("Product", productSchema)
