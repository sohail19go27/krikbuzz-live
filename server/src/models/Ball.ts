import mongoose, { type InferSchemaType, type Model } from "mongoose";

const { model, models, Schema } = mongoose;

const ballSchema = new Schema(
  {
    matchId: { type: String, required: true, index: true },
    seq: { type: Number, required: true },
    innings: { type: Number, required: true },
    overNumber: { type: Number, required: true },
    ballInOver: { type: Number, required: true },
    runsOffBat: { type: Number, required: true },
    extras: { type: Number, required: true },
    extraType: { type: String, default: null },
    isLegalDelivery: { type: Boolean, required: true },
    isWicket: { type: Boolean, required: true },
    wicketType: { type: String, default: null },
    batsman: { type: String, required: true },
    bowler: { type: String, required: true },
    commentary: { type: String, default: null }
  },
  { timestamps: true }
);

ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });

export type BallDocument = InferSchemaType<typeof ballSchema>;
export const Ball =
  (models.Ball as Model<BallDocument> | undefined) ??
  model<BallDocument>("Ball", ballSchema);
