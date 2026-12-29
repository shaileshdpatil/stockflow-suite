import { type Model, Schema, type Types, model, models } from "mongoose";

export interface IWarehouse {
  companyId: Types.ObjectId;
  name: string;
  code: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const warehouseSchema = new Schema<IWarehouse>(
  {
    companyId: {
      type: Schema.Types.ObjectId,
      ref: "Company",
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    code: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

warehouseSchema.index({ companyId: 1, code: 1 }, { unique: true });
warehouseSchema.index({ companyId: 1, isActive: 1, name: 1 });

export const Warehouse: Model<IWarehouse> =
  (models.Warehouse as Model<IWarehouse>) ||
  model<IWarehouse>("Warehouse", warehouseSchema);
