import { Prisma, Vehicle } from "@prisma/client";
import { randomUUID } from "crypto";
import { prisma } from "../../config/prisma";
import { supabaseAdmin } from "../../config/supabase";
import { env } from "../../config/env";
import { AppError } from "../../utils/AppError";
import { CreateVehicleInput, UpdateVehicleInput, ListVehiclesQuery } from "./vehicle.schemas";

const MAX_IMAGES_PER_VEHICLE = 10;

// Turn a database row into the JSON the frontend receives
// (money columns become plain numbers, location is grouped like the old API)
export function toVehicleResponse(vehicle: Vehicle) {
    let pricePerDay: number | null = null;
    if (vehicle.pricePerDay !== null) {
        pricePerDay = Number(vehicle.pricePerDay);
    }

    return {
        id: vehicle.id,
        ownerId: vehicle.ownerId,
        title: vehicle.title,
        description: vehicle.description,
        vehicleType: vehicle.vehicleType,
        brand: vehicle.brand,
        model: vehicle.model,
        year: vehicle.year,
        fuelType: vehicle.fuelType,
        transmission: vehicle.transmission,
        pricePerHour: Number(vehicle.pricePerHour),
        pricePerDay: pricePerDay,
        securityDeposit: Number(vehicle.securityDeposit),
        location: {
            latitude: vehicle.latitude,
            longitude: vehicle.longitude,
            address: vehicle.address,
        },
        city: vehicle.city,
        images: vehicle.images,
        isAvailable: vehicle.isAvailable,
        isVerified: vehicle.isVerified,
        createdAt: vehicle.createdAt,
        updatedAt: vehicle.updatedAt,
    };
}

// Load a vehicle and make sure the caller owns it
async function findOwnedVehicle(ownerId: string, vehicleId: string): Promise<Vehicle> {
    const vehicle = await prisma.vehicle.findFirst({
        where: { id: vehicleId, archivedAt: null },
    });

    if (!vehicle) {
        throw new AppError(404, "VEHICLE_NOT_FOUND", "Vehicle not found.");
    }
    if (vehicle.ownerId !== ownerId) {
        throw new AppError(403, "NOT_VEHICLE_OWNER", "You can only manage your own vehicles.");
    }
    return vehicle;
}

// ---------- Public ----------

// GET /vehicles with filters and pages
export async function listVehicles(query: ListVehiclesQuery) {
    // start with "not deleted"
    const where: Prisma.VehicleWhereInput = { archivedAt: null };

    // add each filter only if it was sent
    if (query.vehicleType) {
        where.vehicleType = query.vehicleType;
    }
    if (query.city) {
        where.city = { equals: query.city, mode: "insensitive" };
    }
    if (query.available === "true") {
        where.isAvailable = true;
    }
    if (query.available === "false") {
        where.isAvailable = false;
    }

    // price range
    const priceFilter: Prisma.DecimalFilter = {};
    let hasPriceFilter = false;
    if (query.minPrice !== undefined) {
        priceFilter.gte = query.minPrice;
        hasPriceFilter = true;
    }
    if (query.maxPrice !== undefined) {
        priceFilter.lte = query.maxPrice;
        hasPriceFilter = true;
    }
    if (hasPriceFilter) {
        where.pricePerHour = priceFilter;
    }

    // pagination
    const skip = (query.page - 1) * query.limit;

    const total = await prisma.vehicle.count({ where: where });
    const rows = await prisma.vehicle.findMany({
        where: where,
        orderBy: { createdAt: "desc" },
        skip: skip,
        take: query.limit,
    });

    // shape every row
    const vehicles = [];
    for (const row of rows) {
        vehicles.push(toVehicleResponse(row));
    }

    return {
        vehicles: vehicles,
        pagination: {
            page: query.page,
            limit: query.limit,
            total: total,
            totalPages: Math.ceil(total / query.limit),
        },
    };
}

// GET /vehicles/:id
export async function getVehicleById(vehicleId: string) {
    const vehicle = await prisma.vehicle.findFirst({
        where: { id: vehicleId, archivedAt: null },
        include: { owner: { select: { id: true, fullName: true } } },
    });

    if (!vehicle) {
        throw new AppError(404, "VEHICLE_NOT_FOUND", "Vehicle not found.");
    }

    const response = toVehicleResponse(vehicle);
    return {
        ...response,
        owner: { id: vehicle.owner.id, fullName: vehicle.owner.fullName },
    };
}

// ---------- Owner only ----------

// POST /vehicles
export async function createVehicle(ownerId: string, input: CreateVehicleInput) {
    const vehicle = await prisma.vehicle.create({
        data: {
            ownerId: ownerId,
            title: input.title,
            description: input.description,
            vehicleType: input.vehicleType,
            brand: input.brand,
            model: input.model,
            year: input.year,
            fuelType: input.fuelType,
            transmission: input.transmission,
            pricePerHour: input.pricePerHour,
            pricePerDay: input.pricePerDay,
            securityDeposit: input.securityDeposit,
            latitude: input.location.latitude,
            longitude: input.location.longitude,
            address: input.location.address,
            city: input.city,
            images: input.images,
            isAvailable: input.isAvailable,
        },
    });
    return toVehicleResponse(vehicle);
}

// GET /vehicles/mine
export async function listMyVehicles(ownerId: string) {
    const rows = await prisma.vehicle.findMany({
        where: { ownerId: ownerId, archivedAt: null },
        orderBy: { createdAt: "desc" },
    });

    const vehicles = [];
    for (const row of rows) {
        vehicles.push(toVehicleResponse(row));
    }
    return vehicles;
}

// PATCH /vehicles/:id
export async function updateVehicle(ownerId: string, vehicleId: string, input: UpdateVehicleInput) {
    await findOwnedVehicle(ownerId, vehicleId);

    // copy only the fields that were sent
    const data: Prisma.VehicleUpdateInput = {
        title: input.title,
        description: input.description,
        vehicleType: input.vehicleType,
        brand: input.brand,
        model: input.model,
        year: input.year,
        fuelType: input.fuelType,
        transmission: input.transmission,
        pricePerHour: input.pricePerHour,
        pricePerDay: input.pricePerDay,
        securityDeposit: input.securityDeposit,
        city: input.city,
        images: input.images,
        isAvailable: input.isAvailable,
    };

    // location comes as one object
    if (input.location) {
        data.latitude = input.location.latitude;
        data.longitude = input.location.longitude;
        data.address = input.location.address;
    }

    const vehicle = await prisma.vehicle.update({
        where: { id: vehicleId },
        data: data,
    });
    return toVehicleResponse(vehicle);
}

// DELETE /vehicles/:id - soft delete so history is never lost
export async function archiveVehicle(ownerId: string, vehicleId: string) {
    await findOwnedVehicle(ownerId, vehicleId);

    await prisma.vehicle.update({
        where: { id: vehicleId },
        data: { archivedAt: new Date(), isAvailable: false },
    });
}

// POST /vehicles/:id/images - upload photos to Supabase Storage
export async function addVehicleImages(ownerId: string, vehicleId: string, files: Express.Multer.File[]) {
    const vehicle = await findOwnedVehicle(ownerId, vehicleId);

    if (files.length === 0) {
        throw new AppError(400, "NO_FILES", "Attach at least one image in the 'images' field.");
    }
    if (vehicle.images.length + files.length > MAX_IMAGES_PER_VEHICLE) {
        throw new AppError(400, "TOO_MANY_IMAGES", `A vehicle can have at most ${MAX_IMAGES_PER_VEHICLE} images.`);
    }

    // upload each file and remember its public URL
    const newUrls: string[] = [];
    for (const file of files) {
        // file extension from the type, e.g. image/png -> png
        let extension = "jpg";
        if (file.mimetype === "image/png") {
            extension = "png";
        }
        if (file.mimetype === "image/webp") {
            extension = "webp";
        }

        // owner/vehicle/random-name.ext
        const path = `${ownerId}/${vehicleId}/${randomUUID()}.${extension}`;

        const upload = await supabaseAdmin.storage
            .from(env.VEHICLE_IMAGES_BUCKET)
            .upload(path, file.buffer, { contentType: file.mimetype, upsert: false });

        if (upload.error) {
            throw new AppError(502, "UPLOAD_FAILED", "Could not upload the image. Please try again.");
        }

        const publicUrl = supabaseAdmin.storage.from(env.VEHICLE_IMAGES_BUCKET).getPublicUrl(path);
        newUrls.push(publicUrl.data.publicUrl);
    }

    // add the new URLs after the existing ones
    const allImages: string[] = [];
    for (const url of vehicle.images) {
        allImages.push(url);
    }
    for (const url of newUrls) {
        allImages.push(url);
    }

    const updated = await prisma.vehicle.update({
        where: { id: vehicleId },
        data: { images: allImages },
    });
    return toVehicleResponse(updated);
}
