import { type Model, Schema, type Types, model, models } from "mongoose";

export interface ICustomer {
  companyId: Types.ObjectId;
  name: string;
  code: string;
  email: string;
  phone: string;
  address: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const customerSchema = new Schema<ICustomer>(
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
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: "",
    },
    phone: {
      type: String,
      trim: true,
      default: "",
    },
    address: {
      type: String,
      trim: true,
      default: "",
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

customerSchema.index({ companyId: 1, code: 1 }, { unique: true });
customerSchema.index({ companyId: 1, isActive: 1, name: 1 });

export const Customer: Model<ICustomer> =
  (models.Customer as Model<ICustomer>) ||
  model<ICustomer>("Customer", customerSchema);
