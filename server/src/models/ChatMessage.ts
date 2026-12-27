import mongoose, { type InferSchemaType } from "mongoose";

const { model, models, Schema } = mongoose;

const chatMessageSchema = new Schema(
  {
    matchId: { type: String, required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    text: { type: String, required: true }
  },
  { timestamps: true }
);

export type ChatMessageDocument = InferSchemaType<typeof chatMessageSchema>;
export const ChatMessage = models.ChatMessage ?? model("ChatMessage", chatMessageSchema);
