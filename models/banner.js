const mongoose = require("mongoose")

const bannerSchema = new mongoose.Schema(
  {
    identifier: { type: String, required: true, unique: true }, // 'hero', 'banner-1', 'banner-2'
    title: { type: String, default: "" },
    url: { type: String, default: "" }, // link to section or path
    mediaUrl: { type: String, default: "" },
    mediaType: { type: String, enum: ["image", "video"], default: "image" },
    buttonText: { type: String, default: "Ver más →" }
  },
  { timestamps: true }
)

module.exports = mongoose.model("Banner", bannerSchema)
