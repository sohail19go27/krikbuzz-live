import mongoose, { type InferSchemaType } from "mongoose";

const { model, models, Schema } = mongoose;

const predictionSchema = new Schema(
  {
    matchId: { type: String, required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    innings: { type: Number, required: true },
    overNumber: { type: Number, required: true },
    bucket: { type: String, enum: ["0-5", "6-10", "11+"], required: true },
    pointsAwarded: { type: Number, default: null }
  },
  { timestamps: true }
);

predictionSchema.index(
  { matchId: 1, userId: 1, innings: 1, overNumber: 1 },
  { unique: true }
);

export type PredictionDocument = InferSchemaType<typeof predictionSchema>;
export const Prediction = models.Prediction ?? model("Prediction", predictionSchema);
