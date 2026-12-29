import { type Model, Schema, model, models } from "mongoose";

export interface ICompany {
  name: string;
  slug: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const companySchema = new Schema<ICompany>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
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

companySchema.index({ slug: 1 }, { unique: true });

export const Company: Model<ICompany> =
  (models.Company as Model<ICompany>) ||
  model<ICompany>("Company", companySchema);
