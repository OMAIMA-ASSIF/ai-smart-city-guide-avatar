"""Module de reconnaissance de lieux (Membre 1). Seule fonction appelee par le reste du backend : build_recognizer."""

from .recognizer import LandmarkRecognizer, build_recognizer

__all__ = ["LandmarkRecognizer", "build_recognizer"]
