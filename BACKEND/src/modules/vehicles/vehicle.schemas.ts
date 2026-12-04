import { z } from "zod";

// vehicle type: also accepts the old "scooty" value from the MongoDB version
const vehicleTypeSchema = z.preprocess(
    function (value) {
        if (typeof value !== "string") {
            return value;
        }
        const lower = value.trim().toLowerCase();
        if (lower === "scooty") {
            return "scooter";
        }
        return lower;
    },
    z.enum(["scooter", "bike", "car"])
);

const fuelTypeSchema = z.string().trim().toLowerCase().pipe(z.enum(["petrol", "diesel", "electric", "cng", "hybrid"]));
const transmissionSchema = z.string().trim().toLowerCase().pipe(z.enum(["manual", "automatic"]));

// pickup location (same shape as the old MongoDB model)
const locationSchema = z.strictObject({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    address: z.string().trim().max(300).optional(),
});

// POST /vehicles body. ownerId is NOT accepted: the owner always comes from the login token.
export const createVehicleSchema = z.strictObject({
    title: z.string().trim().min(3).max(120),
    description: z.string().trim().max(4000).optional(),
    vehicleType: vehicleTypeSchema,
    brand: z.string().trim().max(60).optional(),
    model: z.string().trim().max(60).optional(),
    year: z.number().int().min(1990).max(2100).optional(),
    fuelType: fuelTypeSchema.optional(),
    transmission: transmissionSchema.optional(),
    pricePerHour: z.number().positive("Price must be greater than 0"),
    pricePerDay: z.number().positive().optional(),
    securityDeposit: z.number().min(0).optional(),
    location: locationSchema,
    city: z.string().trim().max(80).optional(),
    images: z.array(z.url()).max(10).optional(),
    isAvailable: z.boolean().optional(),
});

// PATCH /vehicles/:id body: every field optional, at least one required
export const updateVehicleSchema = createVehicleSchema
    .partial()
    .refine(function (data) {
        return Object.keys(data).length > 0;
    }, "Send at least one field to update.");

// GET /vehicles query string
export const listVehiclesQuerySchema = z.object({
    vehicleType: vehicleTypeSchema.optional(),
    city: z.string().trim().max(80).optional(),
    minPrice: z.coerce.number().min(0).optional(),
    maxPrice: z.coerce.number().min(0).optional(),
    available: z.enum(["true", "false"]).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
});

// :id in the URL must be a UUID
export const vehicleIdParamSchema = z.object({
    id: z.uuid("Vehicle id is not valid."),
});

export type CreateVehicleInput = z.infer<typeof createVehicleSchema>;
export type UpdateVehicleInput = z.infer<typeof updateVehicleSchema>;
export type ListVehiclesQuery = z.infer<typeof listVehiclesQuerySchema>;
