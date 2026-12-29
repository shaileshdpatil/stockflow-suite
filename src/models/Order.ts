import { type Model, Schema, type Types, model, models } from "mongoose";
import { ORDER_STATUSES, type OrderStatus } from "@/lib/orders/constants";

export { ORDER_STATUSES, type OrderStatus };

export interface IOrderItem {
  productId: Types.ObjectId;
  sku: string;
  name: string;
  qty: number;
  unitPrice: number;
}

export interface IOrderTimelineEntry {
  status: OrderStatus;
  userId: Types.ObjectId;
  time: Date;
  note: string;
}

export interface IOrder {
  companyId: Types.ObjectId;
  orderNumber: string;
  customerId: Types.ObjectId;
  warehouseId: Types.ObjectId;
  items: IOrderItem[];
  total: number;
  status: OrderStatus;
  timeline: IOrderTimelineEntry[];
  createdAt: Date;
  updatedAt: Date;
}

const orderItemSchema = new Schema<IOrderItem>(
  {
    productId: {
      type: Schema.Types.ObjectId,
      ref: "Product",
      required: true,
    },
    sku: {
      type: String,
      required: true,
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    qty: {
      type: Number,
      required: true,
      min: 1,
    },
    unitPrice: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  { _id: false }
);

const orderTimelineSchema = new Schema<IOrderTimelineEntry>(
  {
    status: {
      type: String,
      enum: ORDER_STATUSES,
      required: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    time: {
      type: Date,
      required: true,
      default: Date.now,
    },
    note: {
      type: String,
      trim: true,
      default: "",
    },
  },
  { _id: false }
);

const orderSchema = new Schema<IOrder>(
  {
    companyId: {
      type: Schema.Types.ObjectId,
      ref: "Company",
      required: true,
    },
    orderNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    customerId: {
      type: Schema.Types.ObjectId,
      ref: "Customer",
      required: true,
    },
    warehouseId: {
      type: Schema.Types.ObjectId,
      ref: "Warehouse",
      required: true,
    },
    items: {
      type: [orderItemSchema],
      required: true,
      validate: [
        (items: IOrderItem[]) => Array.isArray(items) && items.length > 0,
        "Order must have at least one item",
      ],
    },
    total: {
      type: Number,
      required: true,
      min: 0,
    },
    status: {
      type: String,
      enum: ORDER_STATUSES,
      required: true,
      default: "DRAFT",
    },
    timeline: {
      type: [orderTimelineSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

orderSchema.index({ companyId: 1, orderNumber: 1 }, { unique: true });
orderSchema.index({ companyId: 1, createdAt: -1 });
orderSchema.index({ companyId: 1, status: 1, createdAt: -1 });
orderSchema.index({ companyId: 1, warehouseId: 1, status: 1, createdAt: -1 });
orderSchema.index({ companyId: 1, customerId: 1, createdAt: -1 });

export const Order: Model<IOrder> =
  (models.Order as Model<IOrder>) || model<IOrder>("Order", orderSchema);
