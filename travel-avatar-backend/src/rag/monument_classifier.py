import open_clip
import torch
from PIL import Image
import os
import io
import uuid
from qdrant_client import QdrantClient
from qdrant_client.models import Distance, VectorParams, PointStruct
from loguru import logger
from src.config import config


class MonumentClassifier:
    def __init__(self, collection_name="monuments"):
        logger.info("Initializing MonumentClassifier")

        # Load CLIP model
        logger.info("Loading CLIP model: ViT-B-32")
        self.model, _, self.preprocess = open_clip.create_model_and_transforms(
            "ViT-B-32", pretrained="laion2b_s34b_b79k"
        )
        self.model.eval()
        logger.success("CLIP model loaded successfully")

        # Get Qdrant URL from env
        qdrant_url = config.QDRANT_URL or ":memory:"
        logger.info(f"Connecting to Qdrant at: {qdrant_url}")
        self.client = QdrantClient(url=qdrant_url)
        self.collection_name = collection_name

        # Create collection
        try:
            self.client.create_collection(
                collection_name=collection_name,
                vectors_config=VectorParams(size=512, distance=Distance.COSINE),
            )
            logger.success(f"Collection '{collection_name}' created")
        except Exception:
            logger.warning(
                f"Collection '{collection_name}' already exists."
            )
            # self.client.delete_collection(collection_name)

    def load_monuments(self, folder_path):
        """Load and upsert monuments"""
        logger.info(f"Loading monuments from {folder_path}...")

        points = []
        for filename in os.listdir(folder_path):
            if filename.endswith((".jpg", ".jpeg", ".png")):
                monument_name = filename.split(".")[0]

                try:
                    img_path = os.path.join(folder_path, filename)
                    image = Image.open(img_path).convert("RGB")
                    image_tensor = self.preprocess(image).unsqueeze(0)

                    with torch.no_grad():
                        embedding = self.model.encode_image(image_tensor)
                        embedding = embedding / embedding.norm(dim=-1, keepdim=True)

                    point_id = str(uuid.uuid5(uuid.NAMESPACE_DNS, monument_name))

                    points.append(
                        PointStruct(
                            id=point_id,
                            vector=embedding.squeeze().tolist(),
                            payload={"name": monument_name},
                        )
                    )
                    logger.debug(f"✓ Loaded: {monument_name}")
                except Exception as e:
                    logger.error(f"Failed to load {filename}: {e}")

        self.client.upsert(collection_name=self.collection_name, points=points)
        logger.success(f"Upserted {len(points)} monuments to Qdrant")

    def classify(self, image_path):
        """Find best match"""
        logger.info(f"Classifying image: {image_path}")

        try:
            image = Image.open(image_path).convert("RGB")
            image_tensor = self.preprocess(image).unsqueeze(0)

            with torch.no_grad():
                embedding = self.model.encode_image(image_tensor)
                embedding = embedding / embedding.norm(dim=-1, keepdim=True)

            results = self.client.query_points(
                collection_name=self.collection_name,
                query=embedding.squeeze().tolist(),
                limit=1,
            ).points

            result_name = results[0].payload["name"]
            result_score = results[0].score

            logger.success(
                f"Classification result: {result_name} (confidence: {result_score:.2f})"
            )
            return result_name, result_score
        except Exception as e:
            logger.error(f"Classification failed: {e}")
            raise

    def classify_top_k(self, image_path, k=3):
        """Get top K matches"""
        logger.info(f"Getting top {k} matches for: {image_path}")

        try:
            image = Image.open(image_path).convert("RGB")
            image_tensor = self.preprocess(image).unsqueeze(0)

            with torch.no_grad():
                embedding = self.model.encode_image(image_tensor)
                embedding = embedding / embedding.norm(dim=-1, keepdim=True)

            results = self.client.query_points(
                collection_name=self.collection_name,
                query=embedding.squeeze().tolist(),
                limit=k,
            ).points

            matches = [(r.payload["name"], r.score) for r in results]
            logger.success(f"Found {len(matches)} matches")
            return matches
        except Exception as e:
            logger.error(f"Top-K classification failed: {e}")
            raise

    def classify_from_bytes(self, image_bytes, k=1):
        """Classify image from bytes directly"""
        logger.info(f"Classifying from image bytes ({len(image_bytes)} bytes)")

        try:
            # Convert bytes to PIL Image
            image_io = io.BytesIO(image_bytes)
            image = Image.open(image_io).convert("RGB")
            logger.debug(f"Image loaded successfully: {image.size} {image.format}")

            image_tensor = self.preprocess(image).unsqueeze(0)

            with torch.no_grad():
                embedding = self.model.encode_image(image_tensor)
                embedding = embedding / embedding.norm(dim=-1, keepdim=True)

            results = self.client.query_points(
                collection_name=self.collection_name,
                query=embedding.squeeze().tolist(),
                limit=k,
            ).points

            matches = [(r.payload["name"], r.score) for r in results]
            logger.success(f"Found {len(matches)} matches for the image")
            return matches
        except Exception as e:
            logger.error(
                f"Classification failed: {e}\n"
                f"Image bytes length: {len(image_bytes)}\n"
                f"First 100 bytes: {image_bytes[:100]}"
            )
            raise

