import mongoose, { type InferSchemaType, type Model } from "mongoose";

const { model, models, Schema } = mongoose;

const matchSchema = new Schema(
  {
    _id: { type: String, required: true },
    teamA: { type: String, required: true },
    teamB: { type: String, required: true },
    status: { type: String, enum: ["live", "completed"], required: true },
    currentInnings: { type: Number, default: 1, required: true },
    currentOver: { type: Number, default: 0, required: true }
  },
  { timestamps: true }
);

export type MatchDocument = InferSchemaType<typeof matchSchema>;
export const Match =
  (models.Match as Model<MatchDocument> | undefined) ??
  model<MatchDocument>("Match", matchSchema);
