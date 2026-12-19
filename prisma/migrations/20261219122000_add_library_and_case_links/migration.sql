-- CreateEnum
CREATE TYPE "LibraryCategory" AS ENUM ('ARTICLES', 'IMAGES', 'OTHERS');

-- CreateTable
CREATE TABLE "library_sections" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "library_sections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "library_items" (
    "id" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "fileType" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "category" "LibraryCategory" NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "library_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "case_library_links" (
    "id" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "libraryItemId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "case_library_links_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "library_sections_name_key" ON "library_sections"("name");

-- CreateIndex
CREATE INDEX "library_items_sectionId_idx" ON "library_items"("sectionId");

-- CreateIndex
CREATE INDEX "library_items_category_idx" ON "library_items"("category");

-- CreateIndex
CREATE INDEX "case_library_links_caseId_idx" ON "case_library_links"("caseId");

-- CreateIndex
CREATE INDEX "case_library_links_libraryItemId_idx" ON "case_library_links"("libraryItemId");

-- CreateIndex
CREATE UNIQUE INDEX "case_library_links_caseId_libraryItemId_key" ON "case_library_links"("caseId", "libraryItemId");

-- AddForeignKey
ALTER TABLE "library_sections" ADD CONSTRAINT "library_sections_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "library_sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_library_links" ADD CONSTRAINT "case_library_links_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "Case"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_library_links" ADD CONSTRAINT "case_library_links_libraryItemId_fkey" FOREIGN KEY ("libraryItemId") REFERENCES "library_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
