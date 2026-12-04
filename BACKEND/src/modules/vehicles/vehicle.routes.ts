import { Router } from "express";
import multer from "multer";
import { authenticate } from "../../middleware/authenticate";
import { requireRole } from "../../middleware/requireRole";
import { AppError } from "../../utils/AppError";
import {
    getAllVehiclesController,
    getVehicleController,
    createVehicleController,
    getMyVehiclesController,
    updateVehicleController,
    deleteVehicleController,
    uploadVehicleImagesController,
} from "./vehicle.controller";

const router = Router();

// image uploads: kept in memory, max 5 files of 5 MB, only jpeg/png/webp
const allowedImageTypes = ["image/jpeg", "image/png", "image/webp"];
const imageUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024, files: 5 },
    fileFilter: function (req, file, callback) {
        if (allowedImageTypes.includes(file.mimetype)) {
            callback(null, true);
        } else {
            callback(new AppError(400, "INVALID_FILE_TYPE", "Only JPEG, PNG and WebP images are allowed."));
        }
    },
});

// ----- public -----
router.get("/", getAllVehiclesController);

// ----- owners only -----
// "/mine" must come before "/:id", otherwise "mine" would be read as an id
router.get("/mine", authenticate, requireRole("OWNER"), getMyVehiclesController);
router.post("/", authenticate, requireRole("OWNER"), createVehicleController);
router.patch("/:id", authenticate, requireRole("OWNER"), updateVehicleController);
router.delete("/:id", authenticate, requireRole("OWNER"), deleteVehicleController);
router.post(
    "/:id/images",
    authenticate,
    requireRole("OWNER"),
    imageUpload.array("images", 5),
    uploadVehicleImagesController
);

// ----- public (keep last) -----
router.get("/:id", getVehicleController);

export default router;
