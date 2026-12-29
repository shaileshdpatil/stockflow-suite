import { type Model, Schema, type Types, model, models } from "mongoose";

export interface IStock {
  companyId: Types.ObjectId;
  productId: Types.ObjectId;
  warehouseId: Types.ObjectId;
  onHand: number;
  reserved: number;
  createdAt: Date;
  updatedAt: Date;
}

const stockSchema = new Schema<IStock>(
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
    onHand: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    reserved: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

stockSchema.index(
  { companyId: 1, productId: 1, warehouseId: 1 },
  { unique: true }
);
stockSchema.index({ companyId: 1, warehouseId: 1, onHand: 1 });

export const Stock: Model<IStock> =
  (models.Stock as Model<IStock>) || model<IStock>("Stock", stockSchema);
