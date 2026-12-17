import unittest
from unittest.mock import patch

import numpy as np

from backend.services import embeddings
from backend.services.errors import IntegrationError


class FakeModel:
    def __init__(self, dimensions=embeddings.EMBEDDING_DIMENSIONS):
        self.dimensions = dimensions
        self.calls = []

    def encode(self, contents, **kwargs):
        self.calls.append((contents, kwargs))
        return np.ones((len(contents), self.dimensions), dtype=np.float32)


class EmbeddingTests(unittest.TestCase):
    def test_documents_and_queries_use_same_normalized_768d_encoder(self):
        model = FakeModel()
        with patch.object(embeddings, "_get_model", return_value=model):
            documents = embeddings.embed_documents(["chunk one", "chunk two"])
            query = embeddings.embed_query("find a decision")

        self.assertEqual(len(documents), 2)
        self.assertTrue(all(len(vector) == 768 for vector in documents))
        self.assertEqual(len(query), 768)
        self.assertTrue(all(call[1]["normalize_embeddings"] for call in model.calls))
        self.assertEqual(model.calls[0][0], ["chunk one", "chunk two"])
        self.assertEqual(model.calls[1][0], ["find a decision"])

    def test_empty_documents_do_not_load_model(self):
        with patch.object(embeddings, "_get_model") as get_model:
            self.assertEqual(embeddings.embed_documents([]), [])
        get_model.assert_not_called()

    def test_rejects_vectors_incompatible_with_database_dimension(self):
        model = FakeModel(dimensions=384)
        with patch.object(embeddings, "_get_model", return_value=model):
            with self.assertRaisesRegex(IntegrationError, "768-dimensional"):
                embeddings.embed_documents(["chunk"])

    def test_rejects_empty_query(self):
        with patch.object(embeddings, "_get_model") as get_model:
            with self.assertRaisesRegex(IntegrationError, "empty search query"):
                embeddings.embed_query("  ")
        get_model.assert_not_called()


if __name__ == "__main__":
    unittest.main()
