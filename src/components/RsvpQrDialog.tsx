"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import QRCode from "react-qr-code";
import { toast } from "sonner";
import { CheckCircle2, Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";

type SaveMethod = "photo" | "google" | "apple";

const SAVE_METHOD_LABELS: Record<SaveMethod, string> = {
	photo: "QR code saved as a photo",
	google: "Pass added to Google Wallet",
	apple: "Pass added to Apple Wallet",
};

interface RsvpQrDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	qrValue: string;
	/** Resolves true when the pass was created/opened successfully. */
	onAddToGoogleWallet: () => Promise<boolean>;
	/** Resolves true when the pass was created/downloaded successfully. */
	onAddToAppleWallet: () => Promise<boolean>;
	isCreatingGoogleWallet: boolean;
	isCreatingAppleWallet: boolean;
	/** Sends the RSVP request. Only callable once the QR has been saved. */
	onConfirm: () => void;
	isSubmitting: boolean;
}

const QR_EXPORT_SIZE = 1024;
const QR_EXPORT_PADDING = 64;

/** Render the QR SVG onto a canvas and return it as a PNG blob. */
async function svgToPngBlob(svg: SVGSVGElement): Promise<Blob> {
	const clone = svg.cloneNode(true) as SVGSVGElement;
	clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
	clone.setAttribute("width", String(QR_EXPORT_SIZE));
	clone.setAttribute("height", String(QR_EXPORT_SIZE));

	const svgUrl = URL.createObjectURL(
		new Blob([new XMLSerializer().serializeToString(clone)], {
			type: "image/svg+xml;charset=utf-8",
		})
	);

	try {
		const img = await new Promise<HTMLImageElement>((resolve, reject) => {
			const image = new window.Image();
			image.onload = () => resolve(image);
			image.onerror = () => reject(new Error("Failed to load QR image"));
			image.src = svgUrl;
		});

		const canvas = document.createElement("canvas");
		const total = QR_EXPORT_SIZE + QR_EXPORT_PADDING * 2;
		canvas.width = total;
		canvas.height = total;
		const ctx = canvas.getContext("2d");
		if (!ctx) throw new Error("Canvas not supported");

		ctx.fillStyle = "#ffffff";
		ctx.fillRect(0, 0, total, total);
		ctx.drawImage(
			img,
			QR_EXPORT_PADDING,
			QR_EXPORT_PADDING,
			QR_EXPORT_SIZE,
			QR_EXPORT_SIZE
		);

		return await new Promise<Blob>((resolve, reject) =>
			canvas.toBlob(
				(blob) =>
					blob ? resolve(blob) : reject(new Error("Failed to export QR")),
				"image/png"
			)
		);
	} finally {
		URL.revokeObjectURL(svgUrl);
	}
}

export default function RsvpQrDialog({
	open,
	onOpenChange,
	qrValue,
	onAddToGoogleWallet,
	onAddToAppleWallet,
	isCreatingGoogleWallet,
	isCreatingAppleWallet,
	onConfirm,
	isSubmitting,
}: RsvpQrDialogProps) {
	const qrContainerRef = useRef<HTMLDivElement>(null);
	const [savedVia, setSavedVia] = useState<SaveMethod | null>(null);
	const [isSavingPhoto, setIsSavingPhoto] = useState(false);

	// Require a fresh save every time the dialog is opened.
	useEffect(() => {
		if (open) setSavedVia(null);
	}, [open]);

	const isBusy =
		isSubmitting ||
		isSavingPhoto ||
		isCreatingGoogleWallet ||
		isCreatingAppleWallet;

	const handleSavePhoto = async () => {
		const svg = qrContainerRef.current?.querySelector("svg");
		if (!svg) {
			toast.error("QR code not ready yet. Please try again.");
			return;
		}

		setIsSavingPhoto(true);
		try {
			const blob = await svgToPngBlob(svg);
			const file = new File([blob], "hackpsu_qr_code.png", {
				type: "image/png",
			});

			// On mobile, the share sheet offers "Save Image" to the photo library.
			if (
				typeof navigator.share === "function" &&
				typeof navigator.canShare === "function" &&
				navigator.canShare({ files: [file] })
			) {
				try {
					await navigator.share({ files: [file], title: "HackPSU QR Code" });
				} catch (error) {
					// User dismissed the share sheet — don't count it as saved.
					if ((error as DOMException)?.name === "AbortError") return;
					throw error;
				}
			} else {
				const url = URL.createObjectURL(blob);
				const link = document.createElement("a");
				link.href = url;
				link.download = file.name;
				document.body.appendChild(link);
				link.click();
				link.remove();
				setTimeout(() => URL.revokeObjectURL(url), 1000);
			}

			setSavedVia("photo");
			toast.success("QR code saved!");
		} catch (error) {
			console.error("Error saving QR code:", error);
			toast.error("Failed to save QR code. Please try again.");
		} finally {
			setIsSavingPhoto(false);
		}
	};

	const handleGoogle = async () => {
		if (await onAddToGoogleWallet()) setSavedVia("google");
	};

	const handleApple = async () => {
		if (await onAddToAppleWallet()) setSavedVia("apple");
	};

	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				if (isSubmitting) return;
				onOpenChange(next);
			}}
		>
			<DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
				<DialogHeader>
					<DialogTitle>Save your check-in QR code</DialogTitle>
					<DialogDescription>
						You&apos;ll need this QR code to check in at HackPSU. Save it as a
						photo or add it to your wallet to finish your RSVP.
					</DialogDescription>
				</DialogHeader>

				<div className="flex justify-center">
					<div
						ref={qrContainerRef}
						className="bg-white p-4 rounded-lg shadow-lg"
					>
						<QRCode value={qrValue} size={220} level="H" />
					</div>
				</div>

				<div className="space-y-3">
					<Button
						variant="outline"
						className="w-full"
						onClick={handleSavePhoto}
						disabled={isBusy}
					>
						{isSavingPhoto ? (
							<Loader2 className="mr-2 h-4 w-4 animate-spin" />
						) : (
							<Download className="mr-2 h-4 w-4" />
						)}
						Save QR code as photo
					</Button>

					<div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
						<button
							type="button"
							onClick={handleGoogle}
							disabled={isBusy}
							aria-label="Add to Google Wallet"
							className="flex justify-center items-center h-[52px] transition-opacity hover:opacity-80 disabled:opacity-50 disabled:cursor-not-allowed"
						>
							{isCreatingGoogleWallet ? (
								<Loader2 className="h-6 w-6 animate-spin" />
							) : (
								<Image
									src="/google_wallet.svg"
									alt="Add to Google Wallet"
									width={180}
									height={52}
								/>
							)}
						</button>
						<button
							type="button"
							onClick={handleApple}
							disabled={isBusy}
							aria-label="Add to Apple Wallet"
							className="flex justify-center items-center h-[52px] transition-opacity hover:opacity-80 disabled:opacity-50 disabled:cursor-not-allowed"
						>
							{isCreatingAppleWallet ? (
								<Loader2 className="h-6 w-6 animate-spin" />
							) : (
								<Image
									src="/apple_wallet.svg"
									alt="Add to Apple Wallet"
									width={180}
									height={52}
								/>
							)}
						</button>
					</div>

					{savedVia ? (
						<p className="flex items-center justify-center gap-2 text-sm text-green-600">
							<CheckCircle2 className="h-4 w-4" />
							{SAVE_METHOD_LABELS[savedVia]}
						</p>
					) : (
						<p className="text-center text-xs text-muted-foreground">
							Save your QR code using one of the options above to continue.
						</p>
					)}
				</div>

				<div className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
					By confirming, you are committing to attend HackPSU. This cannot be
					undone. <strong>IMPORTANT:</strong> If you confirm and do not attend,
					you may be banned from the next hackathon.
				</div>

				<DialogFooter className="gap-2 sm:gap-0">
					<Button
						variant="outline"
						onClick={() => onOpenChange(false)}
						disabled={isSubmitting}
					>
						Cancel
					</Button>
					<Button
						variant="success"
						onClick={onConfirm}
						disabled={!savedVia || isBusy}
					>
						{isSubmitting ? (
							<Loader2 className="h-4 w-4 animate-spin" />
						) : (
							"Confirm RSVP"
						)}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
