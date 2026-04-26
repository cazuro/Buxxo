const mongoose = require("mongoose")

const topicSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 80 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    adminModel: { type: String, enum: ["celular", "audifonos", "perfume", "estandar"], default: "estandar" },
    bannerUrl: { type: String, default: "" },
    bannerType: { type: String, enum: ["image", "video", ""], default: "" },
    active: { type: Boolean, default: true }
  },
  { timestamps: true }
)

module.exports = mongoose.model("Topic", topicSchema)
