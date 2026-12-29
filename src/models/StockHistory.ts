import { type Model, Schema, type Types, model, models } from "mongoose";

export interface IStockHistory {
  companyId: Types.ObjectId;
  productId: Types.ObjectId;
  warehouseId: Types.ObjectId;
  userId: Types.ObjectId;
  why: string;
  units: number;
  requestId: string;
  createdAt: Date;
}

const stockHistorySchema = new Schema<IStockHistory>(
  {
    companyId: {
      type: Schema.Types.ObjectId,
      ref: "Company",
      required: true,
    },
    productId: {
      type: Schema.Types.ObjectId,
      ref: "Product",
      required: true,
    },
    warehouseId: {
      type: Schema.Types.ObjectId,
      ref: "Warehouse",
      required: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    why: {
      type: String,
      required: true,
      trim: true,
    },
    units: {
      type: Number,
      required: true,
    },
    requestId: {
      type: String,
      required: true,
      trim: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

stockHistorySchema.index(
  { companyId: 1, requestId: 1, productId: 1, warehouseId: 1 },
  { unique: true }
);
stockHistorySchema.index({ companyId: 1, createdAt: -1 });
stockHistorySchema.index({ companyId: 1, warehouseId: 1, createdAt: -1 });
stockHistorySchema.index({ companyId: 1, productId: 1, createdAt: -1 });

export const StockHistory: Model<IStockHistory> =
  (models.StockHistory as Model<IStockHistory>) ||
  model<IStockHistory>("StockHistory", stockHistorySchema);
