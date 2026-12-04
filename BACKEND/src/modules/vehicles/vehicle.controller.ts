import { Request, Response } from "express";
import { getAuth } from "../../middleware/authenticate";
import { parseInput } from "../../utils/parseInput";
import { sendSuccess } from "../../utils/sendSuccess";
import {
    createVehicleSchema,
    updateVehicleSchema,
    listVehiclesQuerySchema,
    vehicleIdParamSchema,
} from "./vehicle.schemas";
import * as vehicleService from "./vehicle.service";

// GET /vehicles (public)
export async function getAllVehiclesController(req: Request, res: Response) {
    const query = parseInput(listVehiclesQuerySchema, req.query);
    const result = await vehicleService.listVehicles(query);
    return sendSuccess(res, 200, "Vehicles fetched.", result);
}

// GET /vehicles/:id (public)
export async function getVehicleController(req: Request, res: Response) {
    const params = parseInput(vehicleIdParamSchema, req.params);
    const vehicle = await vehicleService.getVehicleById(params.id);
    return sendSuccess(res, 200, "Vehicle fetched.", vehicle);
}

// POST /vehicles (owner)
export async function createVehicleController(req: Request, res: Response) {
    const auth = getAuth(req);
    const input = parseInput(createVehicleSchema, req.body);
    const vehicle = await vehicleService.createVehicle(auth.userId, input);
    return sendSuccess(res, 201, "Vehicle created.", vehicle);
}

// GET /vehicles/mine (owner)
export async function getMyVehiclesController(req: Request, res: Response) {
    const auth = getAuth(req);
    const vehicles = await vehicleService.listMyVehicles(auth.userId);
    return sendSuccess(res, 200, "Your vehicles.", vehicles);
}

// PATCH /vehicles/:id (owner of that vehicle)
export async function updateVehicleController(req: Request, res: Response) {
    const auth = getAuth(req);
    const params = parseInput(vehicleIdParamSchema, req.params);
    const input = parseInput(updateVehicleSchema, req.body);
    const vehicle = await vehicleService.updateVehicle(auth.userId, params.id, input);
    return sendSuccess(res, 200, "Vehicle updated.", vehicle);
}

// DELETE /vehicles/:id (owner of that vehicle)
export async function deleteVehicleController(req: Request, res: Response) {
    const auth = getAuth(req);
    const params = parseInput(vehicleIdParamSchema, req.params);
    await vehicleService.archiveVehicle(auth.userId, params.id);
    return sendSuccess(res, 200, "Vehicle removed.", null);
}

// POST /vehicles/:id/images (owner of that vehicle, multipart form field "images")
export async function uploadVehicleImagesController(req: Request, res: Response) {
    const auth = getAuth(req);
    const params = parseInput(vehicleIdParamSchema, req.params);

    // multer puts the uploaded files on req.files
    let files: Express.Multer.File[] = [];
    if (Array.isArray(req.files)) {
        files = req.files;
    }

    const vehicle = await vehicleService.addVehicleImages(auth.userId, params.id, files);
    return sendSuccess(res, 201, "Images uploaded.", vehicle);
}
